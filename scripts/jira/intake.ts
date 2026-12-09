import {
  appendSummary,
  isMainModule,
  optionalEnv,
  requireEnv,
  runMain,
  runUrl,
} from '../lib/actions';
import { createGitHubClient, type GitHubClient } from '../lib/github';
import { selectAgent, type AgentName } from './agent-map';
import { createJiraClient, type JiraClient } from './client';
import { DEFAULT_PROJECT_KEY, jiraLabel, keyPattern, LABELS, STATUS } from './config';
import { checkDefinitionOfReady } from './dor';
import { ISSUE_FIELDS, normalizeIssue, renderGitHubIssue } from './issue';

export type AgentRuntime = 'copilot-coding-agent' | 'actions-cli';

export interface IntakeConfig {
  projectKey: string;
  wipLimit: number;
  runtime: AgentRuntime;
  baseBranch: string;
  storyPointsField?: string;
  runUrl?: string;
}

export interface IntakeInput {
  issueKey?: string;
  dryRun: boolean;
}

export interface IntakeDeps {
  jira: JiraClient;
  github: GitHubClient;
  config: IntakeConfig;
  log?: (message: string) => void;
}

export type IntakeOutcome =
  | 'invalid-key'
  | 'no-candidate'
  | 'wrong-status'
  | 'not-ready'
  | 'wip-limit'
  | 'duplicate'
  | 'dry-run'
  | 'started';

export interface IntakeResult {
  outcome: IntakeOutcome;
  key?: string;
  agent?: AgentName;
  githubIssueUrl?: string;
  trail: string[];
}

export function readyQueueJql(projectKey: string): string {
  return `project = ${projectKey} AND status = "${STATUS.readyForAi}" AND labels = ${LABELS.aiAgent} ORDER BY priority DESC, created ASC`;
}

export function wipJql(projectKey: string): string {
  return `project = ${projectKey} AND status in ("${STATUS.aiInProgress}", "${STATUS.inReview}") AND labels = ${LABELS.aiAgent}`;
}

export async function runIntake(input: IntakeInput, deps: IntakeDeps): Promise<IntakeResult> {
  const { jira, github, config } = deps;
  const trail: string[] = [];
  const note = (message: string) => {
    trail.push(message);
    deps.log?.(message);
  };
  const done = (outcome: IntakeOutcome, extra: Partial<IntakeResult> = {}): IntakeResult => ({
    outcome,
    trail,
    ...extra,
  });

  // 1. Candidate
  let key = input.issueKey?.trim().toUpperCase();
  if (key) {
    if (!keyPattern(config.projectKey).test(key)) {
      note(`Rejected input key "${input.issueKey}": must match ${config.projectKey}-<number>.`);
      return done('invalid-key');
    }
    note(`Candidate from input: ${key}.`);
  } else {
    const [first] = await jira.searchIssues(readyQueueJql(config.projectKey), ['summary'], 1);
    if (!first) {
      note(`No tickets in "${STATUS.readyForAi}". Nothing to do.`);
      return done('no-candidate');
    }
    key = first.key;
    note(`Candidate from JQL sweep: ${key}.`);
  }

  // 2. Fetch (never trust dispatch payloads beyond the key)
  const fields = config.storyPointsField
    ? [...ISSUE_FIELDS, config.storyPointsField]
    : [...ISSUE_FIELDS];
  const issue = normalizeIssue(
    await jira.getIssue(key, fields),
    jira.issueUrl(key),
    config.storyPointsField,
  );
  note(`Fetched ${key}: ${issue.issueType} "${issue.summary}" (status: ${issue.status}).`);

  if (issue.status.toLowerCase() !== STATUS.readyForAi.toLowerCase()) {
    note(`Skipping: status is "${issue.status}", expected "${STATUS.readyForAi}".`);
    return done('wrong-status', { key });
  }

  // 3. Definition of Ready
  const dor = checkDefinitionOfReady(issue);
  if (!dor.ready) {
    note(`Definition of Ready failed:\n${dor.problems.map((p) => `  - ${p}`).join('\n')}`);
    const preview = issue.descriptionMarkdown.slice(0, 1500).replace(/`/g, "'");
    note(`Description as parsed (first 1500 chars):\n\`\`\`\n${preview || '(empty)'}\n\`\`\``);
    if (!input.dryRun) {
      await jira.transitionTo(key, STATUS.needsRefinement);
      await jira.addComment(
        key,
        [
          'AI intake rejected this ticket — Definition of Ready not met:',
          ...dor.problems.map((p) => `• ${p}`),
          'Fix the ticket (the solar-refiner agent can help) and move it back to "Ready for AI".',
          config.runUrl ? `Run: ${config.runUrl}` : '',
        ]
          .filter(Boolean)
          .join('\n'),
      );
    }
    return done('not-ready', { key });
  }
  note('Definition of Ready passed.');

  // 4. WIP limit
  const inFlight = await jira.searchIssues(wipJql(config.projectKey), ['status'], 100);
  if (inFlight.length >= config.wipLimit) {
    note(
      `WIP limit reached (${inFlight.length}/${config.wipLimit}). ${key} stays in "${STATUS.readyForAi}" for the sweeper.`,
    );
    return done('wip-limit', { key });
  }
  note(`WIP ${inFlight.length}/${config.wipLimit} — capacity available.`);

  // 5. Idempotency
  const existing = await github.listOpenIssuesWithLabel(jiraLabel(key));
  if (existing.length > 0) {
    note(
      `Skipping: open GitHub issue/PR already exists for ${key}: ${existing.map((i) => i.html_url).join(', ')}.`,
    );
    return done('duplicate', { key });
  }

  const agent = selectAgent(issue);
  note(`Selected agent: ${agent} (runtime: ${config.runtime}).`);

  if (input.dryRun) {
    note('Dry run — no changes made.');
    return done('dry-run', { key, agent });
  }

  // 6. Claim
  await jira.transitionTo(key, STATUS.aiInProgress);
  await jira.addComment(
    key,
    `Picked up by AI agent ${agent}.${config.runUrl ? `\nRun: ${config.runUrl}` : ''}`,
  );
  note(`Claimed: ${key} → "${STATUS.aiInProgress}".`);

  // 7–8. Mirror to GitHub and hand off to the agent
  try {
    const mirrored = renderGitHubIssue(issue, agent);
    const created = await github.createIssue(mirrored);
    note(`Created GitHub issue #${created.number}: ${created.html_url}.`);

    if (config.runtime === 'copilot-coding-agent') {
      const assigned = await github.assignToCopilot(created.number, {
        customAgent: agent,
        baseBranch: config.baseBranch,
        customInstructions: `Jira ticket ${key}. Follow the "Agent contract" in the issue body. PR title: [${key}] ${issue.summary}`,
      });
      const assignees = (assigned.assignees ?? []).map((a) => a.login);
      if (!assignees.some((login) => /copilot/i.test(login))) {
        throw new Error(
          `Copilot was not assigned to issue #${created.number} (assignees: ${assignees.join(', ') || 'none'}). Is the cloud agent enabled for this repository and the token owner?`,
        );
      }
      note(`Assigned #${created.number} to Copilot with custom agent "${agent}".`);
    } else {
      await github.dispatchWorkflow('agent-run.yml', config.baseBranch, {
        issueKey: key,
        agent,
        issueNumber: String(created.number),
      });
      note(`Dispatched agent-run.yml for #${created.number}.`);
    }

    await jira.addComment(key, `GitHub issue: ${created.html_url}`);
    return done('started', { key, agent, githubIssueUrl: created.html_url });
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    note(`Hand-off failed: ${message}`);
    await jira.transitionTo(key, STATUS.blocked);
    await jira.addComment(
      key,
      `AI hand-off failed: ${message}${config.runUrl ? `\nRun: ${config.runUrl}` : ''}\nSee docs/RUNBOOK.md.`,
    );
    throw error;
  }
}

export function renderSummary(result: IntakeResult): string {
  return [
    '## Jira intake',
    '',
    `**Outcome:** \`${result.outcome}\`${result.key ? ` · **Ticket:** ${result.key}` : ''}${result.agent ? ` · **Agent:** \`${result.agent}\`` : ''}`,
    result.githubIssueUrl ? `\n**GitHub issue:** ${result.githubIssueUrl}` : '',
    '',
    '### Decision trail',
    '',
    ...result.trail.map((line) => `1. ${line.replace(/\n/g, '\n   ')}`),
  ].join('\n');
}

async function main(): Promise<void> {
  const env = process.env;
  const runtime = (optionalEnv('AGENT_RUNTIME') ?? 'actions-cli') as AgentRuntime;
  if (runtime !== 'copilot-coding-agent' && runtime !== 'actions-cli') {
    throw new Error(`Unsupported AGENT_RUNTIME "${String(runtime)}"`);
  }
  const wipLimit = Number(optionalEnv('AI_WIP_LIMIT') ?? '2');
  const dryRun = optionalEnv('DRY_RUN') === 'true';

  const jira = createJiraClient({
    baseUrl: requireEnv('JIRA_BASE_URL'),
    siteUrl: optionalEnv('JIRA_SITE_URL'),
    email: requireEnv('JIRA_USER_EMAIL'),
    apiToken: requireEnv('JIRA_API_TOKEN'),
  });
  // Path A needs a user token (Copilot assignment does not accept GITHUB_TOKEN).
  const token =
    runtime === 'copilot-coding-agent' && !dryRun
      ? requireEnv('COPILOT_ASSIGN_TOKEN')
      : requireEnv('GITHUB_TOKEN');
  const github = createGitHubClient({ token, repository: requireEnv('GITHUB_REPOSITORY') });

  const result = await runIntake(
    { issueKey: optionalEnv('ISSUE_KEY'), dryRun },
    {
      jira,
      github,
      config: {
        projectKey: optionalEnv('JIRA_PROJECT_KEY') ?? DEFAULT_PROJECT_KEY,
        wipLimit: Number.isFinite(wipLimit) ? wipLimit : 2,
        runtime,
        baseBranch: optionalEnv('BASE_BRANCH') ?? 'main',
        storyPointsField: optionalEnv('JIRA_STORY_POINTS_FIELD'),
        runUrl: runUrl(env),
      },
      log: (message) => console.log(message),
    },
  );
  appendSummary(renderSummary(result));
}

if (isMainModule(import.meta.url)) runMain(main);
