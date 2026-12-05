import { type ApiErrorBody, type ApiErrorCode } from '@club/shared';

export const API_BASE = '/api/v1';

/** The API answered with an error. */
export class ApiRequestError extends Error {
  constructor(
    readonly status: number,
    readonly code: ApiErrorCode,
    message: string,
    readonly retryAfter?: number,
  ) {
    super(message);
    this.name = 'ApiRequestError';
  }
}

/** The API could not be reached (offline, or the server is down). */
export class NetworkError extends Error {
  constructor() {
    super('Network unavailable');
    this.name = 'NetworkError';
  }
}

export function isNetworkError(err: unknown): err is NetworkError {
  return err instanceof NetworkError;
}

type RefreshResult = 'ok' | 'failed' | 'offline';
let refreshing: Promise<RefreshResult> | null = null;

/**
 * Renews the session once for all parallel requests. Tabs share the cookies,
 * so a Web Lock lets only one tab rotate the refresh token at a time.
 */
function refreshSession(): Promise<RefreshResult> {
  refreshing ??= (async (): Promise<RefreshResult> => {
    const run = async (): Promise<RefreshResult> => {
      try {
        // Another tab may have renewed the session while we waited for the lock.
        const probe = await fetch(`${API_BASE}/me`, {
          credentials: 'same-origin',
          cache: 'no-store',
        });
        if (probe.ok) return 'ok';
        const res = await fetch(`${API_BASE}/auth/refresh`, {
          method: 'POST',
          credentials: 'same-origin',
        });
        if (res.ok) return 'ok';
        return res.status >= 500 ? 'offline' : 'failed';
      } catch {
        return 'offline';
      }
    };
    try {
      return typeof navigator !== 'undefined' && navigator.locks
        ? await navigator.locks.request('cp-session-refresh', run)
        : await run();
    } finally {
      setTimeout(() => {
        refreshing = null;
      }, 0);
    }
  })();
  return refreshing;
}

function sessionExpired(): void {
  if (typeof window !== 'undefined' && window.location.pathname !== '/login') {
    // A full reload drops every in-memory cache of the expired session.
    // eslint-disable-next-line @next/next/no-location-assign-relative-destination
    window.location.assign('/login');
  }
}

export interface RequestOptions {
  method?: 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE';
  body?: unknown;
  signal?: AbortSignal;
}

/** Sends a request, renews the session once on 401 and turns failures into typed errors. */
async function send(path: string, options: RequestOptions, retry: boolean): Promise<Response> {
  const { method = 'GET', body, signal } = options;
  let res: Response;
  try {
    res = await fetch(`${API_BASE}${path}`, {
      method,
      headers: body === undefined ? undefined : { 'content-type': 'application/json' },
      body: body === undefined ? undefined : JSON.stringify(body),
      credentials: 'same-origin',
      cache: 'no-store',
      signal,
    });
  } catch (err) {
    if (err instanceof DOMException && err.name === 'AbortError') throw err;
    throw new NetworkError();
  }

  if (res.status === 401 && retry && !path.startsWith('/auth/')) {
    const refreshed = await refreshSession();
    if (refreshed === 'ok') return send(path, options, false);
    if (refreshed === 'offline') throw new NetworkError();
    sessionExpired();
  }
  // Our proxy answers 502 when the API is down: treat it like no connection.
  if (res.status === 502 || res.status === 503 || res.status === 504) throw new NetworkError();

  if (!res.ok) {
    let data: Partial<ApiErrorBody> = {};
    try {
      data = (await res.json()) as Partial<ApiErrorBody>;
    } catch {
      // not JSON
    }
    throw new ApiRequestError(
      res.status,
      data.code ?? 'INTERNAL',
      data.message ?? res.statusText,
      data.retryAfter,
    );
  }
  return res;
}

export async function apiFetch<T>(path: string, options: RequestOptions = {}): Promise<T> {
  const res = await send(path, options, true);
  if (res.status === 204) return undefined as T;
  return (await res.json()) as T;
}

export interface DownloadedFile {
  blob: Blob;
  /** The name the server suggests, if any. */
  filename: string | null;
}

/** Loads a file the API builds, such as an Excel report. */
export async function apiDownload(path: string): Promise<DownloadedFile> {
  const res = await send(path, {}, true);
  const name = /filename="([^"]+)"/.exec(res.headers.get('content-disposition') ?? '');
  return { blob: await res.blob(), filename: name?.[1] ?? null };
}
