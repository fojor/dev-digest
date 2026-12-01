import {
  Agent,
  ApiErrorBody,
  ConventionList,
  PrBlastRadius,
  PrMeta,
  Repo,
  ReviewRecord,
  ReviewRunResponse,
  RunSummary,
} from '@devdigest/shared';
import { z } from 'zod';
import { ApiHttpError, ApiUnreachable, ContractMismatch } from '../errors.js';

export type FetchFn = (input: string | URL, init?: RequestInit) => Promise<Response>;

export interface ApiClientOptions {
  baseUrl: URL;
  fetch: FetchFn;
  timeoutMs?: number;
  /** Used for the single retry after a 429 on reads. Defaults to a real timer. */
  sleep?: (ms: number) => Promise<void>;
}

export interface ApiClient {
  readonly baseUrl: string;
  listAgents(): Promise<Agent[]>;
  listRepos(): Promise<Repo[]>;
  listPulls(repoId: string): Promise<PrMeta[]>;
  /** `retry: false` disables the one-shot 429 retry (the wait loop does its own back-off). */
  listRuns(prId: string, opts?: { retry?: boolean }): Promise<RunSummary[]>;
  startReview(prId: string, agentId: string): Promise<ReviewRunResponse>;
  listReviews(prId: string): Promise<ReviewRecord[]>;
  listConventions(repoId: string): Promise<ConventionList>;
  getBlast(prId: string): Promise<PrBlastRadius>;
  /** Raw SSE response; the caller checks `ok` and reads the body. Never times out on its own. */
  openRunEvents(runId: string, signal: AbortSignal): Promise<Response>;
}

const DEFAULT_TIMEOUT_MS = 60_000;
const READ_RETRY_MAX_S = 5;

const realSleep = (ms: number): Promise<void> => new Promise((resolve) => setTimeout(resolve, ms));

function parseRetryAfter(value: string | null): number | undefined {
  if (!value) return undefined;
  const n = Number(value);
  return Number.isFinite(n) && n >= 0 ? Math.ceil(n) : undefined;
}

export function createApiClient(opts: ApiClientOptions): ApiClient {
  const timeoutMs = opts.timeoutMs ?? DEFAULT_TIMEOUT_MS;
  const sleep = opts.sleep ?? realSleep;
  const baseUrl = opts.baseUrl.origin;

  const url = (path: string): URL => new URL(path, opts.baseUrl);

  async function send(path: string, init: RequestInit): Promise<Response> {
    try {
      return await opts.fetch(url(path), init);
    } catch (err) {
      throw new ApiUnreachable(baseUrl, err);
    }
  }

  /** GET with one retry after min(retry-after, 5 s) on 429; POST is never retried. */
  async function request<S extends z.ZodTypeAny>(
    method: 'GET' | 'POST',
    path: string,
    schema: S,
    body?: unknown,
    retry = method === 'GET',
  ): Promise<z.infer<S>> {
    try {
      return await requestOnce(method, path, schema, body);
    } catch (err) {
      if (!retry || !(err instanceof ApiHttpError) || err.status !== 429) throw err;
      await sleep(Math.min(err.retryAfterS ?? READ_RETRY_MAX_S, READ_RETRY_MAX_S) * 1000);
      return requestOnce(method, path, schema, body);
    }
  }

  async function requestOnce<S extends z.ZodTypeAny>(
    method: 'GET' | 'POST',
    path: string,
    schema: S,
    body?: unknown,
  ): Promise<z.infer<S>> {
    const headers: Record<string, string> = { accept: 'application/json' };
    const init: RequestInit = { method, headers, signal: AbortSignal.timeout(timeoutMs) };
    if (body !== undefined) {
      headers['content-type'] = 'application/json';
      init.body = JSON.stringify(body);
    }
    const res = await send(path, init);
    const text = await res.text().catch(() => '');
    let json: unknown;
    let isJson = true;
    try {
      json = text === '' ? undefined : JSON.parse(text);
    } catch {
      isJson = false;
    }

    if (!res.ok) {
      const retryAfterS = parseRetryAfter(res.headers.get('retry-after'));
      const envelope = isJson ? ApiErrorBody.safeParse(json) : undefined;
      if (envelope?.success) {
        const { code, message, details } = envelope.data.error;
        throw new ApiHttpError(res.status, code, message, details, retryAfterS);
      }
      throw new ApiHttpError(res.status, `http_${res.status}`, res.statusText || 'request failed', undefined, retryAfterS);
    }
    if (!isJson) throw new ContractMismatch(path, 'response is not JSON');
    const parsed = schema.safeParse(json);
    if (!parsed.success) {
      const issue = parsed.error.issues[0];
      throw new ContractMismatch(path, issue ? `${issue.path.join('.')}: ${issue.message}` : 'invalid shape');
    }
    return parsed.data as z.infer<S>;
  }

  const seg = encodeURIComponent;

  return {
    baseUrl,
    listAgents: () => request('GET', '/agents', z.array(Agent)),
    listRepos: () => request('GET', '/repos', z.array(Repo)),
    listPulls: (repoId) => request('GET', `/repos/${seg(repoId)}/pulls`, z.array(PrMeta)),
    listRuns: (prId, o) => request('GET', `/pulls/${seg(prId)}/runs`, z.array(RunSummary), undefined, o?.retry ?? true),
    startReview: (prId, agentId) => request('POST', `/pulls/${seg(prId)}/review`, ReviewRunResponse, { agentId }),
    listReviews: (prId) => request('GET', `/pulls/${seg(prId)}/reviews`, z.array(ReviewRecord)),
    listConventions: (repoId) => request('GET', `/repos/${seg(repoId)}/conventions`, ConventionList),
    getBlast: (prId) => request('GET', `/pulls/${seg(prId)}/blast`, PrBlastRadius),
    openRunEvents: (runId, signal) =>
      send(`/runs/${seg(runId)}/events`, { method: 'GET', headers: { accept: 'text/event-stream' }, signal }),
  };
}
