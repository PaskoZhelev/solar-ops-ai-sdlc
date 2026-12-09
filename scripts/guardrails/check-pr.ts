import { readFileSync } from 'node:fs';
import { appendSummary, isMainModule, requireEnv, runMain, warning } from '../lib/actions';
import { createGitHubClient } from '../lib/github';
import { evaluateGuardrails, LABEL_CAREFUL_REVIEW, renderGuardrailReport } from './checks';

interface PullRequestEvent {
  pull_request: {
    number: number;
    title: string;
    draft: boolean;
    additions: number;
    deletions: number;
    user: { login: string };
    labels: { name: string }[];
    base: { sha: string };
    head: { sha: string };
  };
}

const COMMENT_MARKER = '<!-- solar-ops:pr-guardrails -->';

async function main(): Promise<void> {
  const event = JSON.parse(
    readFileSync(requireEnv('GITHUB_EVENT_PATH'), 'utf8'),
  ) as PullRequestEvent;
  const pr = event.pull_request;
  const github = createGitHubClient({
    token: requireEnv('GITHUB_TOKEN'),
    repository: requireEnv('GITHUB_REPOSITORY'),
  });

  const files = await github.listPullRequestFiles(pr.number);
  const touchesPackageJson = files.some((f) => f.filename === 'package.json');
  const [basePackageJson, headPackageJson] = touchesPackageJson
    ? await Promise.all([
        github.getFileContent('package.json', pr.base.sha),
        github.getFileContent('package.json', pr.head.sha),
      ])
    : [undefined, undefined];

  const result = evaluateGuardrails({
    title: pr.title,
    draft: pr.draft,
    author: pr.user.login,
    labels: pr.labels.map((l) => l.name),
    changedLines: pr.additions + pr.deletions,
    files: files.map((f) => f.filename),
    basePackageJson,
    headPackageJson,
  });

  const report = renderGuardrailReport(result);
  console.log(report);
  appendSummary(report);

  // Labelling/commenting is best-effort: fork PRs get a read-only token.
  try {
    if (result.sensitiveFiles.length > 0) {
      await github.addLabels(pr.number, [LABEL_CAREFUL_REVIEW]);
    } else {
      await github.removeLabel(pr.number, LABEL_CAREFUL_REVIEW);
    }
    const hasFindings = result.failures.length > 0 || result.warnings.length > 0;
    await github.upsertComment(pr.number, COMMENT_MARKER, report, { createIfMissing: hasFindings });
  } catch (error) {
    warning(
      `Could not label/comment on PR: ${error instanceof Error ? error.message : String(error)}`,
    );
  }

  if (result.failures.length > 0) {
    for (const failure of result.failures) console.log(`::error::${failure}`);
    process.exitCode = 1;
  }
}

if (isMainModule(import.meta.url)) runMain(main);
