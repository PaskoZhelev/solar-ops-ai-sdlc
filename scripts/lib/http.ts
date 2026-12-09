/** Small fetch wrapper with retries and rate-limit backoff, shared by the Jira and GitHub clients. */

export type FetchLike = (input: string, init?: RequestInit) => Promise<Response>;

export interface HttpClientOptions {
  baseUrl: string;
  headers: Record<string, string>;
  fetchImpl?: FetchLike;
  sleep?: (ms: number) => Promise<void>;
  maxRetries?: number;
  /** Upper bound for a single wait, so a misbehaving Retry-After cannot stall a job. */
  maxDelayMs?: number;
}

export class HttpError extends Error {
  constructor(
    readonly method: string,
    readonly url: string,
    readonly status: number,
    readonly body: string,
  ) {
    super(`${method} ${url} failed with HTTP ${status}: ${body.slice(0, 500)}`);
    this.name = 'HttpError';
  }
}

export interface HttpClient {
  request<T>(method: string, path: string, body?: unknown): Promise<T>;
}

const RETRYABLE_STATUS = new Set([429, 502, 503, 504]);

const defaultSleep = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));

export function retryDelayMs(response: Response, attempt: number, now = Date.now()): number {
  const retryAfter = response.headers.get('retry-after');
  if (retryAfter) {
    const seconds = Number(retryAfter);
    if (Number.isFinite(seconds)) return seconds * 1000;
    const date = Date.parse(retryAfter);
    if (!Number.isNaN(date)) return Math.max(0, date - now);
  }
  const reset = response.headers.get('x-ratelimit-reset');
  if (response.headers.get('x-ratelimit-remaining') === '0' && reset) {
    return Math.max(0, Number(reset) * 1000 - now);
  }
  return 500 * 2 ** attempt;
}

function isRateLimited(response: Response): boolean {
  if (RETRYABLE_STATUS.has(response.status)) return true;
  // GitHub signals secondary rate limits with 403 + retry headers.
  return (
    response.status === 403 &&
    (response.headers.has('retry-after') || response.headers.get('x-ratelimit-remaining') === '0')
  );
}

export function createHttpClient(options: HttpClientOptions): HttpClient {
  const fetchImpl = options.fetchImpl ?? ((input, init) => fetch(input, init));
  const sleep = options.sleep ?? defaultSleep;
  const maxRetries = options.maxRetries ?? 3;
  const maxDelayMs = options.maxDelayMs ?? 60_000;

  return {
    async request<T>(method: string, path: string, body?: unknown): Promise<T> {
      const url = path.startsWith('http') ? path : `${options.baseUrl}${path}`;
      const headers: Record<string, string> = { ...options.headers };
      if (body !== undefined) headers['Content-Type'] = 'application/json';

      for (let attempt = 0; ; attempt++) {
        let response: Response;
        try {
          response = await fetchImpl(url, {
            method,
            headers,
            body: body === undefined ? undefined : JSON.stringify(body),
          });
        } catch (error) {
          if (attempt >= maxRetries) throw error;
          await sleep(Math.min(500 * 2 ** attempt, maxDelayMs));
          continue;
        }

        if (response.ok) {
          if (response.status === 204) return undefined as T;
          const text = await response.text();
          return (text ? JSON.parse(text) : undefined) as T;
        }

        if (attempt < maxRetries && isRateLimited(response)) {
          await sleep(Math.min(retryDelayMs(response, attempt), maxDelayMs));
          continue;
        }

        throw new HttpError(method, url, response.status, await response.text());
      }
    },
  };
}
