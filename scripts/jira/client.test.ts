import { describe, expect, it, vi } from 'vitest';
import { createJiraClient } from './client';

type Handler = (url: string, init: RequestInit) => Response | Promise<Response>;

function fakeFetch(...handlers: Handler[]) {
  const calls: { url: string; init: RequestInit }[] = [];
  const fetchImpl = vi.fn((url: string, init: RequestInit = {}) => {
    calls.push({ url, init });
    const handler = handlers[calls.length - 1];
    if (!handler) throw new Error(`Unexpected request #${calls.length}: ${url}`);
    return Promise.resolve(handler(url, init));
  });
  return { fetchImpl, calls };
}

const json = (body: unknown, status = 200, headers: Record<string, string> = {}) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { 'content-type': 'application/json', ...headers },
  });

const client = (
  fetchImpl: ReturnType<typeof fakeFetch>['fetchImpl'],
  sleep = vi.fn(() => Promise.resolve()),
) =>
  createJiraClient({
    baseUrl: 'https://acme.atlassian.net/',
    email: 'bot@acme.io',
    apiToken: 'tkn',
    fetchImpl,
    sleep,
  });

describe('JiraClient', () => {
  it('sends basic auth and requested fields', async () => {
    const { fetchImpl, calls } = fakeFetch(() => json({ key: 'SOLAR-1', fields: {} }));
    await client(fetchImpl).getIssue('SOLAR-1', ['summary', 'labels']);

    expect(calls[0]?.url).toBe(
      'https://acme.atlassian.net/rest/api/3/issue/SOLAR-1?fields=summary%2Clabels',
    );
    expect((calls[0]?.init.headers as Record<string, string>).Authorization).toBe(
      `Basic ${Buffer.from('bot@acme.io:tkn').toString('base64')}`,
    );
  });

  it('searches with the enhanced JQL endpoint', async () => {
    const { fetchImpl, calls } = fakeFetch(() => json({ issues: [{ key: 'SOLAR-2' }] }));
    const issues = await client(fetchImpl).searchIssues('project = SOLAR', ['summary'], 1);

    expect(issues.map((i) => i.key)).toEqual(['SOLAR-2']);
    expect(calls[0]?.url).toBe('https://acme.atlassian.net/rest/api/3/search/jql');
    expect(JSON.parse(calls[0]?.init.body as string)).toEqual({
      jql: 'project = SOLAR',
      fields: ['summary'],
      maxResults: 1,
    });
  });

  it('resolves transitions by target status name', async () => {
    const { fetchImpl, calls } = fakeFetch(
      () => json({ key: 'SOLAR-1', fields: { status: { name: 'Ready for AI' } } }),
      () => json({ transitions: [{ id: '11', name: 'Start', to: { name: 'AI In Progress' } }] }),
      () => new Response(null, { status: 204 }),
    );
    await expect(client(fetchImpl).transitionTo('SOLAR-1', 'ai in progress')).resolves.toBe(
      'transitioned',
    );
    expect(JSON.parse(calls[2]?.init.body as string)).toEqual({ transition: { id: '11' } });
  });

  it('reports already-in-status and unavailable transitions', async () => {
    const already = fakeFetch(() => json({ key: 'SOLAR-1', fields: { status: { name: 'Done' } } }));
    await expect(client(already.fetchImpl).transitionTo('SOLAR-1', 'Done')).resolves.toBe(
      'already-in-status',
    );

    const missing = fakeFetch(
      () => json({ key: 'SOLAR-1', fields: { status: { name: 'Backlog' } } }),
      () => json({ transitions: [] }),
    );
    await expect(client(missing.fetchImpl).transitionTo('SOLAR-1', 'Done')).resolves.toBe(
      'unavailable',
    );
  });

  it('posts comments as ADF', async () => {
    const { fetchImpl, calls } = fakeFetch(() => json({ id: '1' }, 201));
    await client(fetchImpl).addComment('SOLAR-1', 'hi');
    expect(
      (JSON.parse(calls[0]?.init.body as string) as { body: { type: string } }).body.type,
    ).toBe('doc');
  });

  it('retries rate-limited requests honoring Retry-After', async () => {
    const sleep = vi.fn(() => Promise.resolve());
    const { fetchImpl } = fakeFetch(
      () => json({}, 429, { 'retry-after': '2' }),
      () => json({}, 503),
      () => json({ issues: [] }),
    );
    await client(fetchImpl, sleep).searchIssues('x', []);
    expect(sleep.mock.calls).toEqual([[2000], [1000]]);
  });

  it('throws HttpError with status on non-retryable failures', async () => {
    const { fetchImpl } = fakeFetch(() => json({ errorMessages: ['nope'] }, 404));
    await expect(client(fetchImpl).getIssue('SOLAR-404', [])).rejects.toMatchObject({
      status: 404,
    });
  });

  it('builds browse URLs without double slashes', () => {
    expect(client(fakeFetch().fetchImpl).issueUrl('SOLAR-3')).toBe(
      'https://acme.atlassian.net/browse/SOLAR-3',
    );
  });

  it('uses the site URL for browse links when calling the scoped-token API gateway', async () => {
    const { fetchImpl, calls } = fakeFetch(() => json({ key: 'SOLAR-1', fields: {} }));
    const scoped = createJiraClient({
      baseUrl: 'https://api.atlassian.com/ex/jira/cloud-123',
      siteUrl: 'https://acme.atlassian.net',
      email: 'bot@acme.io',
      apiToken: 'tkn',
      fetchImpl,
    });

    await scoped.getIssue('SOLAR-1', ['summary']);

    expect(calls[0]?.url).toMatch(
      /^https:\/\/api\.atlassian\.com\/ex\/jira\/cloud-123\/rest\/api\/3\//,
    );
    expect(scoped.issueUrl('SOLAR-1')).toBe('https://acme.atlassian.net/browse/SOLAR-1');
  });
});
