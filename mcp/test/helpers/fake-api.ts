// Injected-fetch stub for the DevDigest API: serves JSON (or SSE) by "METHOD /path" with
// `:param` segments. No network involved (spec C18).
import type { FetchFn } from '../../src/api/client.js';

export interface FakeRequest {
  method: string;
  path: string;
  params: Record<string, string>;
  headers: Record<string, string>;
  body: unknown;
}

export interface FakeReply {
  status?: number;
  json?: unknown;
  text?: string;
  headers?: Record<string, string>;
  /** Raw Response (e.g. an SSE stream); wins over json/text. */
  response?: Response;
}

export type FakeHandler = FakeReply | ((req: FakeRequest) => FakeReply | Promise<FakeReply>);

export interface FakeApi {
  fetch: FetchFn;
  calls: FakeRequest[];
  /** Replace or add a route at runtime. */
  set(route: string, handler: FakeHandler): void;
  callsTo(route: string): FakeRequest[];
}

function matchRoute(pattern: string, method: string, path: string): Record<string, string> | null {
  const [pMethod, pPath] = pattern.split(' ') as [string, string];
  if (pMethod !== method) return null;
  const a = pPath.split('/');
  const b = path.split('/');
  if (a.length !== b.length) return null;
  const params: Record<string, string> = {};
  for (let i = 0; i < a.length; i++) {
    const seg = a[i] as string;
    const val = b[i] as string;
    if (seg.startsWith(':')) params[seg.slice(1)] = decodeURIComponent(val);
    else if (seg !== val) return null;
  }
  return params;
}

export function createFakeApi(routes: Record<string, FakeHandler> = {}): FakeApi {
  const table = new Map(Object.entries(routes));
  const calls: FakeRequest[] = [];

  const fetch: FetchFn = async (input, init) => {
    const url = new URL(String(input));
    const method = (init?.method ?? 'GET').toUpperCase();
    const headers: Record<string, string> = {};
    new Headers(init?.headers).forEach((v, k) => {
      headers[k] = v;
    });
    const body = typeof init?.body === 'string' ? (JSON.parse(init.body) as unknown) : undefined;
    for (const [pattern, handler] of table) {
      const params = matchRoute(pattern, method, url.pathname);
      if (!params) continue;
      const req: FakeRequest = { method, path: url.pathname, params, headers, body };
      calls.push(req);
      const reply = typeof handler === 'function' ? await handler(req) : handler;
      if (reply.response) return reply.response;
      const payload = reply.text ?? (reply.json === undefined ? '' : JSON.stringify(reply.json));
      return new Response(payload, {
        status: reply.status ?? 200,
        headers: { 'content-type': 'application/json', ...reply.headers },
      });
    }
    calls.push({ method, path: url.pathname, params: {}, headers, body });
    return new Response(JSON.stringify({ error: { code: 'not_found', message: `no fake route for ${method} ${url.pathname}` } }), {
      status: 404,
      headers: { 'content-type': 'application/json' },
    });
  };

  return {
    fetch,
    calls,
    set: (route, handler) => {
      table.set(route, handler);
    },
    callsTo: (route) => {
      const [m, p] = route.split(' ') as [string, string];
      return calls.filter((c) => matchRoute(`${m} ${p}`, c.method, c.path) !== null);
    },
  };
}

/** An SSE Response from frames; `end: false` keeps the stream open until aborted. */
export function sseResponse(frames: string[], opts: { end?: boolean; signal?: AbortSignal } = {}): Response {
  const enc = new TextEncoder();
  const stream = new ReadableStream<Uint8Array>({
    start(controller) {
      for (const f of frames) controller.enqueue(enc.encode(f));
      if (opts.end !== false) controller.close();
      else opts.signal?.addEventListener('abort', () => controller.error(new Error('aborted')));
    },
  });
  return new Response(stream, { status: 200, headers: { 'content-type': 'text/event-stream' } });
}
