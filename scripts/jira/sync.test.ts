import { describe, expect, it, vi } from 'vitest';
import type { GitHubClient } from '../lib/github';
import type { JiraClient } from './client';
import {
  applyActions,
  keyFromTitle,
  keysFromText,
  linkedIssueNumbers,
  planPullRequestActions,
  planReviewActions,
  planSync,
  resolvePullRequestKeys,
  type PullRequestPayload,
} from './sync';

const pr = (overrides: Partial<PullRequestPayload> = {}): PullRequestPayload => ({
  number: 12,
  title: '[SOLAR-7] Alerts page',
  html_url: 'https://github.com/o/r/pull/12',
  draft: false,
  labels: [],
  ...overrides,
});

describe('key extraction', () => {
  it('reads keys from conventional titles, tolerating [WIP]', () => {
    expect(keyFromTitle('[SOLAR-7] Alerts', 'SOLAR')).toBe('SOLAR-7');
    expect(keyFromTitle('[WIP] [SOLAR-8] Chart', 'SOLAR')).toBe('SOLAR-8');
    expect(keyFromTitle('Fix SOLAR-7 later', 'SOLAR')).toBeUndefined();
  });

  it('finds unique keys in free text', () => {
    expect(keysFromText('[SOLAR-1] a (#3)\n\nMerge SOLAR-2, SOLAR-1, XSOLAR-9', 'SOLAR')).toEqual([
      'SOLAR-1',
      'SOLAR-2',
    ]);
  });

  it('finds issues referenced with closing keywords', () => {
    expect(linkedIssueNumbers('Fixes #12. Also closes: #14, relates to #99, resolved #12')).toEqual(
      [12, 14],
    );
  });

  it('falls back to PR labels, then linked issue labels', async () => {
    const github = {
      getIssue: vi.fn(() => Promise.resolve({ labels: [{ name: 'jira:SOLAR-3' }] })),
    } as unknown as GitHubClient;

    expect(
      await resolvePullRequestKeys(
        pr({ title: 'x', labels: [{ name: 'jira:SOLAR-5' }] }),
        'SOLAR',
        github,
      ),
    ).toEqual(['SOLAR-5']);
    expect(
      await resolvePullRequestKeys(
        pr({ title: 'Add export button', body: 'Fixes #3' }),
        'SOLAR',
        github,
      ),
    ).toEqual(['SOLAR-3']);
    expect(github.getIssue).toHaveBeenCalledWith(3);
  });
});

describe('planPullRequestActions', () => {
  it('links draft PRs without changing status', () => {
    expect(planPullRequestActions('opened', pr({ draft: true }), ['SOLAR-7'])).toEqual([
      { key: 'SOLAR-7', comment: 'Draft pull request opened: https://github.com/o/r/pull/12' },
    ]);
  });

  it.each(['opened', 'ready_for_review'])('moves to In Review on %s', (action) => {
    expect(planPullRequestActions(action, pr(), ['SOLAR-7'])[0]?.transition).toBe('In Review');
  });

  it('moves merged PRs to Done and closed PRs to Needs Refinement', () => {
    expect(
      planPullRequestActions('closed', pr({ merged: true, merge_commit_sha: 'abcdef123' }), [
        'SOLAR-7',
      ])[0],
    ).toEqual({
      key: 'SOLAR-7',
      transition: 'Done',
      comment: 'Merged: https://github.com/o/r/pull/12 (commit abcdef1)',
    });
    expect(
      planPullRequestActions('closed', pr({ merged: false }), ['SOLAR-7'])[0]?.transition,
    ).toBe('Needs Refinement');
  });

  it('ignores other actions', () => {
    expect(planPullRequestActions('synchronize', pr(), ['SOLAR-7'])).toEqual([]);
  });
});

describe('planReviewActions', () => {
  it('comments only for changes requested', () => {
    const review = {
      state: 'changes_requested',
      body: 'Add a test',
      html_url: 'u',
      user: { login: 'pasko' },
    };
    expect(planReviewActions(review, ['SOLAR-7'])).toEqual([
      { key: 'SOLAR-7', comment: 'Changes requested by pasko: Add a test\nu' },
    ]);
    expect(planReviewActions({ ...review, state: 'approved' }, ['SOLAR-7'])).toEqual([]);
  });
});

describe('planSync for deployments', () => {
  it('comments the Pages URL on every key in the deployed commit range', async () => {
    const github = {
      listSuccessfulWorkflowRuns: vi.fn(() =>
        Promise.resolve([
          { id: 2, head_sha: 'new', conclusion: 'success' },
          { id: 1, head_sha: 'old', conclusion: 'success' },
        ]),
      ),
      listCommitMessages: vi.fn(() =>
        Promise.resolve([
          '[SOLAR-1] Add chart (#4)',
          'Merge pull request #5\n\n[SOLAR-2] Add export',
        ]),
      ),
      getPagesUrl: vi.fn(() => Promise.resolve('https://pasko.github.io/solar/')),
    } as unknown as GitHubClient;

    const actions = await planSync(
      'workflow_run',
      { workflow_run: { id: 2, conclusion: 'success', head_sha: 'new', head_branch: 'main' } },
      { github, jira: {} as JiraClient, projectKey: 'SOLAR' },
    );

    expect(github.listCommitMessages).toHaveBeenCalledWith('old', 'new');
    expect(actions.map((a) => a.key)).toEqual(['SOLAR-1', 'SOLAR-2']);
    expect(actions[0]?.comment).toContain('Deployed: https://pasko.github.io/solar/');
  });

  it('ignores failed deployments', async () => {
    const actions = await planSync(
      'workflow_run',
      { workflow_run: { id: 1, conclusion: 'failure', head_sha: 'x' } },
      { github: {} as GitHubClient, jira: {} as JiraClient, projectKey: 'SOLAR' },
    );
    expect(actions).toEqual([]);
  });
});

describe('applyActions', () => {
  it('transitions then comments, and reports unavailable transitions', async () => {
    const jira = {
      transitionTo: vi.fn(() => Promise.resolve('unavailable' as const)),
      addComment: vi.fn(() => Promise.resolve()),
    } as unknown as JiraClient;
    const log = vi.spyOn(console, 'log').mockImplementation(() => undefined);

    const results = await applyActions(
      [{ key: 'SOLAR-7', transition: 'Done', comment: 'Merged' }],
      jira,
    );

    expect(results).toEqual(['SOLAR-7 → "Done": unavailable', 'SOLAR-7: commented']);
    expect(log).toHaveBeenCalledWith(expect.stringContaining('::warning::'));
    log.mockRestore();
  });
});
