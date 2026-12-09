import { createHttpClient, type FetchLike, type HttpClient } from '../lib/http';
import { textToAdf } from './adf';
import type { JiraIssue, JiraTransition } from './types';

export type TransitionResult = 'transitioned' | 'already-in-status' | 'unavailable';

export interface JiraClient {
  readonly baseUrl: string;
  issueUrl(key: string): string;
  getIssue(key: string, fields: readonly string[]): Promise<JiraIssue>;
  searchIssues(jql: string, fields: readonly string[], maxResults?: number): Promise<JiraIssue[]>;
  /** Moves an issue to the status with this name, resolving the transition by target name. */
  transitionTo(key: string, statusName: string): Promise<TransitionResult>;
  addComment(key: string, text: string): Promise<void>;
}

export interface JiraClientOptions {
  /** REST base: https://<site>.atlassian.net, or https://api.atlassian.com/ex/jira/<cloudId> for scoped tokens. */
  baseUrl: string;
  /** Human-facing site for /browse links (defaults to baseUrl). */
  siteUrl?: string;
  email: string;
  apiToken: string;
  fetchImpl?: FetchLike;
  sleep?: (ms: number) => Promise<void>;
}

export function createJiraClient(options: JiraClientOptions): JiraClient {
  const baseUrl = options.baseUrl.replace(/\/+$/, '');
  const siteUrl = (options.siteUrl ?? options.baseUrl).replace(/\/+$/, '');
  const auth = Buffer.from(`${options.email}:${options.apiToken}`).toString('base64');
  const http: HttpClient = createHttpClient({
    baseUrl,
    headers: { Authorization: `Basic ${auth}`, Accept: 'application/json' },
    fetchImpl: options.fetchImpl,
    sleep: options.sleep,
  });

  const getIssue = (key: string, fields: readonly string[]) =>
    http.request<JiraIssue>(
      'GET',
      `/rest/api/3/issue/${encodeURIComponent(key)}?fields=${encodeURIComponent(fields.join(','))}`,
    );

  return {
    baseUrl,

    issueUrl: (key) => `${siteUrl}/browse/${key}`,

    getIssue,

    async searchIssues(jql, fields, maxResults = 50) {
      const result = await http.request<{ issues?: JiraIssue[] }>(
        'POST',
        '/rest/api/3/search/jql',
        {
          jql,
          fields,
          maxResults,
        },
      );
      return result.issues ?? [];
    },

    async transitionTo(key, statusName) {
      const issue = await getIssue(key, ['status']);
      const target = statusName.toLowerCase();
      if (issue.fields.status.name.toLowerCase() === target) return 'already-in-status';

      const { transitions } = await http.request<{ transitions: JiraTransition[] }>(
        'GET',
        `/rest/api/3/issue/${encodeURIComponent(key)}/transitions`,
      );
      const transition = transitions.find((t) => t.to.name.toLowerCase() === target);
      if (!transition) return 'unavailable';

      await http.request('POST', `/rest/api/3/issue/${encodeURIComponent(key)}/transitions`, {
        transition: { id: transition.id },
      });
      return 'transitioned';
    },

    async addComment(key, text) {
      await http.request('POST', `/rest/api/3/issue/${encodeURIComponent(key)}/comment`, {
        body: textToAdf(text),
      });
    },
  };
}
