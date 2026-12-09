import { describe, expect, it, vi } from 'vitest';
import { COPILOT_ASSIGNEE, createGitHubClient } from './github';
import { retryDelayMs } from './http';

const json = (body: unknown, status = 200) =>
  new Response(body === undefined ? null : JSON.stringify(body), { status });

function client(...responses: Response[]) {
  const calls: { url: string; init: RequestInit }[] = [];
  const fetchImpl = vi.fn((url: string, init: RequestInit = {}) => {
    calls.push({ url, init });
    const response = responses[calls.length - 1];
    return response ? Promise.resolve(response) : Promise.reject(new Error(`unexpected ${url}`));
  });
  const github = createGitHubClient({
    token: 't',
    repository: 'o/r',
    fetchImpl,
    sleep: () => Promise.resolve(),
  });
  return { github, calls };
}

describe('GitHubClient', () => {
  it('assigns issues to Copilot with an agent_assignment payload', async () => {
    const { github, calls } = client(json({ number: 1, assignees: [{ login: 'Copilot' }] }, 201));

    await github.assignToCopilot(1, {
      customAgent: 'solar-bugfixer',
      baseBranch: 'main',
      customInstructions: 'x',
    });

    expect(calls[0]?.url).toBe('https://api.github.com/repos/o/r/issues/1/assignees');
    expect(JSON.parse(calls[0]?.init.body as string)).toEqual({
      assignees: [COPILOT_ASSIGNEE],
      agent_assignment: {
        target_repo: 'o/r',
        base_branch: 'main',
        custom_instructions: 'x',
        custom_agent: 'solar-bugfixer',
        model: '',
      },
    });
  });

  it('decodes file content and returns undefined for missing files', async () => {
    const { github } = client(
      json({ content: Buffer.from('{"a":1}').toString('base64') }),
      json({ message: 'Not Found' }, 404),
    );
    expect(await github.getFileContent('package.json', 'abc')).toBe('{"a":1}');
    expect(await github.getFileContent('package.json', 'def')).toBeUndefined();
  });

  it('updates an existing marked comment instead of creating a new one', async () => {
    const { github, calls } = client(json([{ id: 5, body: '<!-- m -->\nold' }]), json({}));
    await github.upsertComment(3, '<!-- m -->', 'new');
    expect(calls[1]?.url).toBe('https://api.github.com/repos/o/r/issues/comments/5');
    expect(calls[1]?.init.method).toBe('PATCH');
  });

  it('does not create a comment when createIfMissing is false', async () => {
    const { github, calls } = client(json([]));
    await github.upsertComment(3, '<!-- m -->', 'new', { createIfMissing: false });
    expect(calls).toHaveLength(1);
  });

  it('paginates list endpoints', async () => {
    const page = Array.from({ length: 100 }, (_, i) => ({
      filename: `f${i}`,
      additions: 1,
      deletions: 0,
    }));
    const { github, calls } = client(
      json(page),
      json([{ filename: 'last', additions: 1, deletions: 0 }]),
    );
    expect(await github.listPullRequestFiles(9)).toHaveLength(101);
    expect(calls[1]?.url).toContain('page=2');
  });

  it('uses a single commit when there is no previous deploy', async () => {
    const { github, calls } = client(json({ commit: { message: '[SOLAR-1] x' } }));
    expect(await github.listCommitMessages(undefined, 'abc')).toEqual(['[SOLAR-1] x']);
    expect(calls[0]?.url).toBe('https://api.github.com/repos/o/r/commits/abc');
  });
});

describe('retryDelayMs', () => {
  it('uses rate-limit reset headers, then exponential backoff', () => {
    const reset = new Response(null, {
      status: 403,
      headers: { 'x-ratelimit-remaining': '0', 'x-ratelimit-reset': '110' },
    });
    expect(retryDelayMs(reset, 0, 100_000)).toBe(10_000);
    expect(retryDelayMs(new Response(null, { status: 503 }), 2)).toBe(2000);
  });
});
