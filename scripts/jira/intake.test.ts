import { describe, expect, it, vi } from 'vitest';
import type { GitHubClient, GitHubIssue } from '../lib/github';
import type { JiraClient } from './client';
import { runIntake, renderSummary, type IntakeConfig } from './intake';
import type { JiraIssue } from './types';

const READY_DESCRIPTION = {
  type: 'doc',
  content: [
    {
      type: 'heading',
      attrs: { level: 2 },
      content: [{ type: 'text', text: 'Acceptance Criteria' }],
    },
    {
      type: 'bulletList',
      content: [
        {
          type: 'listItem',
          content: [{ type: 'paragraph', content: [{ type: 'text', text: 'Toggle persists' }] }],
        },
      ],
    },
  ],
};

function jiraIssue(key: string, overrides: Partial<JiraIssue['fields']> = {}): JiraIssue {
  return {
    key,
    fields: {
      summary: 'Dark mode toggle',
      issuetype: { name: 'Story' },
      labels: ['ai-agent'],
      priority: { name: 'Medium' },
      status: { name: 'Ready for AI' },
      description: READY_DESCRIPTION,
      issuelinks: [],
      ...overrides,
    },
  };
}

function fakeJira(issue: JiraIssue, opts: { queue?: string[]; inFlight?: number } = {}) {
  const jira = {
    baseUrl: 'https://acme.atlassian.net',
    issueUrl: (key: string) => `https://acme.atlassian.net/browse/${key}`,
    getIssue: vi.fn(() => Promise.resolve(issue)),
    searchIssues: vi.fn((jql: string) =>
      Promise.resolve(
        jql.includes('"Ready for AI"')
          ? (opts.queue ?? []).map((key) => ({ key }) as JiraIssue)
          : Array.from(
              { length: opts.inFlight ?? 0 },
              (_, i) => ({ key: `SOLAR-${900 + i}` }) as JiraIssue,
            ),
      ),
    ),
    transitionTo: vi.fn(() => Promise.resolve('transitioned' as const)),
    addComment: vi.fn(() => Promise.resolve()),
  } satisfies JiraClient;
  return jira;
}

function fakeGitHub(
  opts: { existing?: GitHubIssue[]; assignees?: string[]; assignError?: Error } = {},
) {
  const created: GitHubIssue = {
    number: 42,
    title: 't',
    html_url: 'https://github.com/o/r/issues/42',
    labels: [],
  };
  return {
    listOpenIssuesWithLabel: vi.fn(() => Promise.resolve(opts.existing ?? [])),
    createIssue: vi.fn(() => Promise.resolve(created)),
    assignToCopilot: vi.fn(() =>
      opts.assignError
        ? Promise.reject(opts.assignError)
        : Promise.resolve({
            ...created,
            assignees: (opts.assignees ?? ['Copilot']).map((login) => ({ login })),
          }),
    ),
    dispatchWorkflow: vi.fn(() => Promise.resolve()),
  } as unknown as GitHubClient & Record<string, ReturnType<typeof vi.fn>>;
}

const config: IntakeConfig = {
  projectKey: 'SOLAR',
  wipLimit: 2,
  runtime: 'copilot-coding-agent',
  baseBranch: 'main',
  runUrl: 'https://github.com/o/r/actions/runs/1',
};

describe('runIntake', () => {
  it('rejects malformed keys without calling Jira', async () => {
    const jira = fakeJira(jiraIssue('SOLAR-1'));
    const result = await runIntake(
      { issueKey: 'OTHER-1; rm -rf', dryRun: false },
      { jira, github: fakeGitHub(), config },
    );
    expect(result.outcome).toBe('invalid-key');
    expect(jira.getIssue).not.toHaveBeenCalled();
  });

  it('does nothing when the sweep finds no candidates', async () => {
    const result = await runIntake(
      { dryRun: false },
      { jira: fakeJira(jiraIssue('SOLAR-1')), github: fakeGitHub(), config },
    );
    expect(result.outcome).toBe('no-candidate');
  });

  it('skips tickets that are not in Ready for AI', async () => {
    const jira = fakeJira(jiraIssue('SOLAR-4', { status: { name: 'Backlog' } }));
    const result = await runIntake(
      { issueKey: 'solar-4', dryRun: false },
      { jira, github: fakeGitHub(), config },
    );
    expect(result.outcome).toBe('wrong-status');
    expect(jira.transitionTo).not.toHaveBeenCalled();
  });

  it('moves DoR failures to Needs Refinement with a comment', async () => {
    const jira = fakeJira(jiraIssue('SOLAR-15', { description: null }));
    const result = await runIntake(
      { issueKey: 'SOLAR-15', dryRun: false },
      { jira, github: fakeGitHub(), config },
    );

    expect(result.outcome).toBe('not-ready');
    expect(jira.transitionTo).toHaveBeenCalledWith('SOLAR-15', 'Needs Refinement');
    expect(jira.addComment).toHaveBeenCalledWith(
      'SOLAR-15',
      expect.stringContaining('Acceptance Criteria'),
    );
  });

  it('leaves the ticket queued when the WIP limit is reached', async () => {
    const jira = fakeJira(jiraIssue('SOLAR-4'), { inFlight: 2 });
    const result = await runIntake(
      { issueKey: 'SOLAR-4', dryRun: false },
      { jira, github: fakeGitHub(), config },
    );
    expect(result.outcome).toBe('wip-limit');
    expect(jira.transitionTo).not.toHaveBeenCalled();
  });

  it('skips when a GitHub issue already exists for the key', async () => {
    const github = fakeGitHub({ existing: [{ number: 7, title: 'x', html_url: 'u', labels: [] }] });
    const result = await runIntake(
      { issueKey: 'SOLAR-4', dryRun: false },
      { jira: fakeJira(jiraIssue('SOLAR-4')), github, config },
    );
    expect(result.outcome).toBe('duplicate');
    expect(github.createIssue).not.toHaveBeenCalled();
  });

  it('makes no changes in dry-run mode', async () => {
    const jira = fakeJira(jiraIssue('SOLAR-4'), { queue: ['SOLAR-4'] });
    const github = fakeGitHub();
    const result = await runIntake({ dryRun: true }, { jira, github, config });

    expect(result).toMatchObject({
      outcome: 'dry-run',
      key: 'SOLAR-4',
      agent: 'solar-implementer',
    });
    expect(jira.transitionTo).not.toHaveBeenCalled();
    expect(github.createIssue).not.toHaveBeenCalled();
  });

  it('claims, mirrors and assigns to Copilot with the selected custom agent', async () => {
    const jira = fakeJira(
      jiraIssue('SOLAR-1', {
        issuetype: { name: 'Bug' },
        description: {
          type: 'doc',
          content: [
            {
              type: 'paragraph',
              content: [{ type: 'text', text: 'Steps to reproduce: open settings' }],
            },
            { type: 'paragraph', content: [{ type: 'text', text: 'Expected: toggle works' }] },
            { type: 'paragraph', content: [{ type: 'text', text: 'Actual: nothing happens' }] },
            {
              type: 'paragraph',
              content: [{ type: 'text', text: 'Acceptance Criteria: toggle switches theme' }],
            },
          ],
        },
      }),
    );
    const github = fakeGitHub();

    const result = await runIntake(
      { issueKey: 'SOLAR-1', dryRun: false },
      { jira, github, config },
    );

    expect(result).toMatchObject({
      outcome: 'started',
      agent: 'solar-bugfixer',
      githubIssueUrl: 'https://github.com/o/r/issues/42',
    });
    expect(jira.transitionTo).toHaveBeenCalledWith('SOLAR-1', 'AI In Progress');
    expect(github.createIssue).toHaveBeenCalledWith(
      expect.objectContaining({
        title: '[SOLAR-1] Dark mode toggle',
        labels: ['ai-agent', 'jira:SOLAR-1', 'type:bug'],
      }),
    );
    expect(github.assignToCopilot).toHaveBeenCalledWith(
      42,
      expect.objectContaining({ customAgent: 'solar-bugfixer', baseBranch: 'main' }),
    );
    expect(renderSummary(result)).toContain('`started`');
  });

  it('dispatches agent-run.yml for the actions-cli runtime', async () => {
    const github = fakeGitHub();
    await runIntake(
      { issueKey: 'SOLAR-4', dryRun: false },
      {
        jira: fakeJira(jiraIssue('SOLAR-4')),
        github,
        config: { ...config, runtime: 'actions-cli' },
      },
    );
    expect(github.dispatchWorkflow).toHaveBeenCalledWith('agent-run.yml', 'main', {
      issueKey: 'SOLAR-4',
      agent: 'solar-implementer',
      issueNumber: '42',
    });
    expect(github.assignToCopilot).not.toHaveBeenCalled();
  });

  it('marks the ticket Blocked when Copilot is not actually assigned', async () => {
    const jira = fakeJira(jiraIssue('SOLAR-4'));
    const github = fakeGitHub({ assignees: [] });

    await expect(
      runIntake({ issueKey: 'SOLAR-4', dryRun: false }, { jira, github, config }),
    ).rejects.toThrow(/Copilot was not assigned/);
    expect(jira.transitionTo).toHaveBeenLastCalledWith('SOLAR-4', 'Blocked');
  });
});
