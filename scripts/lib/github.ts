import { createHttpClient, HttpError, type FetchLike, type HttpClient } from './http';

/** GitHub login used to assign issues to the Copilot cloud (coding) agent. */
export const COPILOT_ASSIGNEE = 'copilot-swe-agent[bot]';

export interface GitHubLabel {
  name: string;
}

export interface GitHubIssue {
  number: number;
  title: string;
  html_url: string;
  body?: string | null;
  labels: (GitHubLabel | string)[];
  assignees?: { login: string }[];
  pull_request?: unknown;
}

export interface GitHubPullRequestFile {
  filename: string;
  additions: number;
  deletions: number;
}

export interface GitHubComment {
  id: number;
  body?: string;
}

export interface GitHubWorkflowRun {
  id: number;
  head_sha: string;
  conclusion: string | null;
}

export interface CopilotAssignment {
  customAgent: string;
  baseBranch: string;
  customInstructions: string;
}

export interface GitHubClient {
  getIssue(issueNumber: number): Promise<GitHubIssue>;
  listOpenIssuesWithLabel(label: string): Promise<GitHubIssue[]>;
  createIssue(input: { title: string; body: string; labels: string[] }): Promise<GitHubIssue>;
  assignToCopilot(issueNumber: number, assignment: CopilotAssignment): Promise<GitHubIssue>;
  dispatchWorkflow(
    workflowFile: string,
    ref: string,
    inputs: Record<string, string>,
  ): Promise<void>;
  listPullRequestFiles(pullNumber: number): Promise<GitHubPullRequestFile[]>;
  getFileContent(path: string, ref: string): Promise<string | undefined>;
  addLabels(issueNumber: number, labels: string[]): Promise<void>;
  removeLabel(issueNumber: number, label: string): Promise<void>;
  upsertComment(
    issueNumber: number,
    marker: string,
    body: string,
    options?: { createIfMissing?: boolean },
  ): Promise<void>;
  listSuccessfulWorkflowRuns(workflowFile: string, branch: string): Promise<GitHubWorkflowRun[]>;
  listCommitMessages(base: string | undefined, head: string): Promise<string[]>;
  getPagesUrl(): Promise<string | undefined>;
}

export interface GitHubClientOptions {
  token: string;
  repository: string; // "owner/repo"
  apiUrl?: string;
  fetchImpl?: FetchLike;
  sleep?: (ms: number) => Promise<void>;
}

export function labelNames(issue: Pick<GitHubIssue, 'labels'>): string[] {
  return issue.labels.map((label) => (typeof label === 'string' ? label : label.name));
}

export function createGitHubClient(options: GitHubClientOptions): GitHubClient {
  const http: HttpClient = createHttpClient({
    baseUrl: options.apiUrl ?? 'https://api.github.com',
    headers: {
      Authorization: `Bearer ${options.token}`,
      Accept: 'application/vnd.github+json',
      'X-GitHub-Api-Version': '2022-11-28',
      'User-Agent': 'solar-ops-automation',
    },
    fetchImpl: options.fetchImpl,
    sleep: options.sleep,
  });
  const repo = `/repos/${options.repository}`;

  async function paginate<T>(path: string, maxPages = 10): Promise<T[]> {
    const items: T[] = [];
    const sep = path.includes('?') ? '&' : '?';
    for (let page = 1; page <= maxPages; page++) {
      const batch = await http.request<T[]>('GET', `${path}${sep}per_page=100&page=${page}`);
      items.push(...batch);
      if (batch.length < 100) break;
    }
    return items;
  }

  return {
    getIssue: (issueNumber) => http.request('GET', `${repo}/issues/${issueNumber}`),

    listOpenIssuesWithLabel: (label) =>
      paginate<GitHubIssue>(`${repo}/issues?state=open&labels=${encodeURIComponent(label)}`),

    createIssue: (input) => http.request('POST', `${repo}/issues`, input),

    async assignToCopilot(issueNumber, assignment) {
      return http.request<GitHubIssue>('POST', `${repo}/issues/${issueNumber}/assignees`, {
        assignees: [COPILOT_ASSIGNEE],
        agent_assignment: {
          target_repo: options.repository,
          base_branch: assignment.baseBranch,
          custom_instructions: assignment.customInstructions,
          custom_agent: assignment.customAgent,
          model: '',
        },
      });
    },

    async dispatchWorkflow(workflowFile, ref, inputs) {
      await http.request('POST', `${repo}/actions/workflows/${workflowFile}/dispatches`, {
        ref,
        inputs,
      });
    },

    listPullRequestFiles: (pullNumber) =>
      paginate<GitHubPullRequestFile>(`${repo}/pulls/${pullNumber}/files`, 30),

    async getFileContent(path, ref) {
      try {
        const file = await http.request<{ content?: string; encoding?: string }>(
          'GET',
          `${repo}/contents/${path}?ref=${encodeURIComponent(ref)}`,
        );
        if (!file?.content) return undefined;
        return Buffer.from(file.content, 'base64').toString('utf8');
      } catch (error) {
        if (error instanceof HttpError && error.status === 404) return undefined;
        throw error;
      }
    },

    async addLabels(issueNumber, labels) {
      if (labels.length === 0) return;
      await http.request('POST', `${repo}/issues/${issueNumber}/labels`, { labels });
    },

    async removeLabel(issueNumber, label) {
      try {
        await http.request(
          'DELETE',
          `${repo}/issues/${issueNumber}/labels/${encodeURIComponent(label)}`,
        );
      } catch (error) {
        if (!(error instanceof HttpError && error.status === 404)) throw error;
      }
    },

    async upsertComment(issueNumber, marker, body, { createIfMissing = true } = {}) {
      const comments = await paginate<GitHubComment>(`${repo}/issues/${issueNumber}/comments`);
      const existing = comments.find((c) => c.body?.includes(marker));
      const fullBody = `${marker}\n${body}`;
      if (existing) {
        await http.request('PATCH', `${repo}/issues/comments/${existing.id}`, { body: fullBody });
      } else if (createIfMissing) {
        await http.request('POST', `${repo}/issues/${issueNumber}/comments`, { body: fullBody });
      }
    },

    async listSuccessfulWorkflowRuns(workflowFile, branch) {
      const result = await http.request<{ workflow_runs: GitHubWorkflowRun[] }>(
        'GET',
        `${repo}/actions/workflows/${workflowFile}/runs?status=success&branch=${encodeURIComponent(branch)}&per_page=10`,
      );
      return result.workflow_runs;
    },

    async listCommitMessages(base, head) {
      if (!base || base === head) {
        const commit = await http.request<{ commit: { message: string } }>(
          'GET',
          `${repo}/commits/${head}`,
        );
        return [commit.commit.message];
      }
      const comparison = await http.request<{ commits: { commit: { message: string } }[] }>(
        'GET',
        `${repo}/compare/${base}...${head}`,
      );
      return comparison.commits.map((c) => c.commit.message);
    },

    async getPagesUrl() {
      try {
        const pages = await http.request<{ html_url?: string }>('GET', `${repo}/pages`);
        return pages.html_url;
      } catch (error) {
        if (error instanceof HttpError && (error.status === 404 || error.status === 403)) {
          return undefined;
        }
        throw error;
      }
    },
  };
}
