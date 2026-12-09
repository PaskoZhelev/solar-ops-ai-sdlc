import { readFileSync } from 'node:fs';
import {
  appendSummary,
  isMainModule,
  optionalEnv,
  requireEnv,
  runMain,
  warning,
} from '../lib/actions';
import { createGitHubClient, labelNames, type GitHubClient } from '../lib/github';
import { createJiraClient, type JiraClient } from './client';
import { DEFAULT_PROJECT_KEY, keyMatcher, LABELS, STATUS } from './config';

export interface PullRequestPayload {
  number: number;
  title: string;
  body?: string | null;
  html_url: string;
  draft?: boolean;
  merged?: boolean;
  merge_commit_sha?: string | null;
  labels?: { name: string }[];
}

export interface ReviewPayload {
  state: string;
  body?: string | null;
  html_url: string;
  user?: { login: string } | null;
}

export interface WorkflowRunPayload {
  id: number;
  conclusion: string | null;
  head_sha: string;
  head_branch?: string | null;
}

export interface SyncAction {
  key: string;
  transition?: string;
  comment?: string;
}

export function keysFromText(text: string, projectKey: string): string[] {
  return [...new Set(text.match(keyMatcher(projectKey)) ?? [])];
}

/** Key from a conventional title like "[SOLAR-7] Add chart" (tolerates a leading "[WIP]"). */
export function keyFromTitle(title: string, projectKey: string): string | undefined {
  const match = new RegExp(`^\\s*(?:\\[WIP\\]\\s*)?\\[(${projectKey}-\\d+)\\]`, 'i').exec(title);
  return match?.[1]?.toUpperCase();
}

/** Issue numbers referenced with closing keywords ("Fixes #12"). */
export function linkedIssueNumbers(body: string | null | undefined): number[] {
  const matches = (body ?? '').matchAll(
    /\b(?:close[sd]?|fix(?:e[sd])?|resolve[sd]?)\s*:?\s+#(\d+)\b/gi,
  );
  return [...new Set([...matches].map((m) => Number(m[1])))];
}

function keysFromLabels(labels: readonly string[]): string[] {
  return labels
    .filter((l) => l.startsWith(LABELS.jiraPrefix))
    .map((l) => l.slice(LABELS.jiraPrefix.length));
}

export async function resolvePullRequestKeys(
  pr: PullRequestPayload,
  projectKey: string,
  github: Pick<GitHubClient, 'getIssue'>,
): Promise<string[]> {
  const fromTitle = keyFromTitle(pr.title, projectKey);
  if (fromTitle) return [fromTitle];

  const fromLabels = keysFromLabels((pr.labels ?? []).map((l) => l.name));
  if (fromLabels.length > 0) return fromLabels;

  const keys = new Set<string>();
  for (const issueNumber of linkedIssueNumbers(pr.body)) {
    const issue = await github.getIssue(issueNumber);
    keysFromLabels(labelNames(issue)).forEach((k) => keys.add(k));
  }
  return [...keys];
}

export function planPullRequestActions(
  action: string,
  pr: PullRequestPayload,
  keys: readonly string[],
): SyncAction[] {
  const forEach = (make: (key: string) => SyncAction) => keys.map(make);

  switch (action) {
    case 'opened':
    case 'reopened':
      // A draft PR means the agent is still working: keep "AI In Progress", just link it.
      return pr.draft
        ? forEach((key) => ({ key, comment: `Draft pull request opened: ${pr.html_url}` }))
        : forEach((key) => ({
            key,
            transition: STATUS.inReview,
            comment: `Pull request ready for review: ${pr.html_url}`,
          }));
    case 'ready_for_review':
      return forEach((key) => ({
        key,
        transition: STATUS.inReview,
        comment: `Pull request ready for review: ${pr.html_url}`,
      }));
    case 'closed':
      return pr.merged
        ? forEach((key) => ({
            key,
            transition: STATUS.done,
            comment: `Merged: ${pr.html_url}${pr.merge_commit_sha ? ` (commit ${pr.merge_commit_sha.slice(0, 7)})` : ''}`,
          }))
        : forEach((key) => ({
            key,
            transition: STATUS.needsRefinement,
            comment: `PR closed without merge: ${pr.html_url}\nRevisit the ticket or agent instructions before retrying.`,
          }));
    default:
      return [];
  }
}

export function planReviewActions(review: ReviewPayload, keys: readonly string[]): SyncAction[] {
  if (review.state.toLowerCase() !== 'changes_requested') return [];
  const summary = (review.body ?? '').trim().slice(0, 500) || '(no summary)';
  return keys.map((key) => ({
    key,
    comment: `Changes requested by ${review.user?.login ?? 'a reviewer'}: ${summary}\n${review.html_url}`,
  }));
}

export function planDeployActions(
  keys: readonly string[],
  pagesUrl: string,
  sha: string,
): SyncAction[] {
  return keys.map((key) => ({ key, comment: `Deployed: ${pagesUrl} (commit ${sha.slice(0, 7)})` }));
}

export async function applyActions(
  actions: readonly SyncAction[],
  jira: JiraClient,
  log: (message: string) => void = console.log,
): Promise<string[]> {
  const results: string[] = [];
  for (const action of actions) {
    if (action.transition) {
      const result = await jira.transitionTo(action.key, action.transition);
      const line = `${action.key} → "${action.transition}": ${result}`;
      results.push(line);
      if (result === 'unavailable') {
        warning(`${line}. Check the Jira workflow allows this transition.`);
      } else {
        log(line);
      }
    }
    if (action.comment) {
      await jira.addComment(action.key, action.comment);
      results.push(`${action.key}: commented`);
    }
  }
  return results;
}

export interface SyncDeps {
  jira: JiraClient;
  github: GitHubClient;
  projectKey: string;
  deployWorkflowFile?: string;
  fallbackPagesUrl?: string;
}

export async function planSync(
  eventName: string,
  payload: Record<string, unknown>,
  deps: SyncDeps,
): Promise<SyncAction[]> {
  const { github, projectKey } = deps;

  if (eventName === 'pull_request' || eventName === 'pull_request_target') {
    const pr = payload.pull_request as PullRequestPayload;
    const keys = await resolvePullRequestKeys(pr, projectKey, github);
    return planPullRequestActions(String(payload.action), pr, keys);
  }

  if (eventName === 'pull_request_review') {
    const pr = payload.pull_request as PullRequestPayload;
    const keys = await resolvePullRequestKeys(pr, projectKey, github);
    return planReviewActions(payload.review as ReviewPayload, keys);
  }

  if (eventName === 'workflow_run') {
    const run = payload.workflow_run as WorkflowRunPayload;
    if (run.conclusion !== 'success') return [];
    const runs = await github.listSuccessfulWorkflowRuns(
      deps.deployWorkflowFile ?? 'deploy.yml',
      run.head_branch ?? 'main',
    );
    const previous = runs.find((r) => r.id !== run.id && r.head_sha !== run.head_sha);
    const messages = await github.listCommitMessages(previous?.head_sha, run.head_sha);
    const keys = keysFromText(messages.join('\n'), projectKey);
    const pagesUrl = (await github.getPagesUrl()) ?? deps.fallbackPagesUrl;
    if (!pagesUrl || keys.length === 0) return [];
    return planDeployActions(keys, pagesUrl, run.head_sha);
  }

  return [];
}

async function main(): Promise<void> {
  const eventName = requireEnv('GITHUB_EVENT_NAME');
  const payload = JSON.parse(readFileSync(requireEnv('GITHUB_EVENT_PATH'), 'utf8')) as Record<
    string,
    unknown
  >;
  const repository = requireEnv('GITHUB_REPOSITORY');
  const [owner, repo] = repository.split('/');

  const jira = createJiraClient({
    baseUrl: requireEnv('JIRA_BASE_URL'),
    siteUrl: optionalEnv('JIRA_SITE_URL'),
    email: requireEnv('JIRA_USER_EMAIL'),
    apiToken: requireEnv('JIRA_API_TOKEN'),
  });
  const github = createGitHubClient({ token: requireEnv('GITHUB_TOKEN'), repository });

  const actions = await planSync(eventName, payload, {
    jira,
    github,
    projectKey: optionalEnv('JIRA_PROJECT_KEY') ?? DEFAULT_PROJECT_KEY,
    fallbackPagesUrl: `https://${owner?.toLowerCase()}.github.io/${repo}/`,
  });

  if (actions.length === 0) {
    console.log(`No Jira actions for ${eventName}.`);
    appendSummary(`## Jira sync\n\nNo Jira actions for \`${eventName}\`.`);
    return;
  }

  const results = await applyActions(actions, jira);
  appendSummary(['## Jira sync', '', ...results.map((r) => `- ${r}`)].join('\n'));
}

if (isMainModule(import.meta.url)) runMain(main);
