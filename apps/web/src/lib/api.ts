import type { ApiError as ApiErrorBody, AuthResponse } from '@netstock/shared';

/**
 * Thin fetch wrapper.
 * - The access token lives only in memory (not localStorage), so XSS cannot steal a long-lived credential.
 * - The refresh token is an httpOnly cookie; on a 401 we refresh once and retry the request.
 */

export class ApiError extends Error {
  constructor(
    readonly status: number,
    readonly body: ApiErrorBody,
  ) {
    super(body.message);
  }

  get code(): string | undefined {
    return this.body.code;
  }
}

let accessToken: string | null = null;
let refreshing: Promise<AuthResponse | null> | null = null;
let onSessionLost: (() => void) | null = null;

export const setAccessToken = (token: string | null) => {
  accessToken = token;
};

/** Called when the session cannot be renewed (e.g. expired or revoked) so the UI can go back to login. */
export const setSessionLostHandler = (handler: (() => void) | null) => {
  onSessionLost = handler;
};

/** Single-flight refresh: concurrent 401s share one refresh request (the token rotates on every use). */
export function refreshSession(): Promise<AuthResponse | null> {
  refreshing ??= fetch('/api/auth/refresh', { method: 'POST', credentials: 'same-origin' })
    .then(async (res) => {
      if (!res.ok) return null;
      const session = (await res.json()) as AuthResponse;
      accessToken = session.accessToken;
      return session;
    })
    .catch(() => null)
    .finally(() => {
      refreshing = null;
    });
  return refreshing;
}

type Query = Record<string, string | number | boolean | null | undefined>;

interface RequestOptions {
  method?: string;
  body?: unknown;
  query?: Query;
  /** Skip the refresh-and-retry dance (used by auth endpoints). */
  noRetry?: boolean;
}

function buildUrl(path: string, query?: Query): string {
  const url = new URL(`/api${path}`, window.location.origin);
  for (const [key, value] of Object.entries(query ?? {})) {
    if (value !== undefined && value !== null && value !== '') url.searchParams.set(key, String(value));
  }
  return url.pathname + url.search;
}

async function rawRequest(path: string, opts: RequestOptions): Promise<Response> {
  const headers: Record<string, string> = {};
  if (accessToken) headers.Authorization = `Bearer ${accessToken}`;
  let body: BodyInit | undefined;
  if (opts.body instanceof FormData) {
    body = opts.body;
  } else if (opts.body !== undefined) {
    headers['Content-Type'] = 'application/json';
    body = JSON.stringify(opts.body);
  }
  return fetch(buildUrl(path, opts.query), {
    method: opts.method ?? 'GET',
    headers,
    body,
    credentials: 'same-origin',
  });
}

async function toError(res: Response): Promise<ApiError> {
  let body: ApiErrorBody;
  try {
    body = (await res.json()) as ApiErrorBody;
  } catch {
    body = { statusCode: res.status, message: res.status >= 500 ? 'Error del servidor' : 'Error inesperado' };
  }
  return new ApiError(res.status, body);
}

async function send(path: string, opts: RequestOptions = {}): Promise<Response> {
  let res: Response;
  try {
    res = await rawRequest(path, opts);
  } catch {
    throw new ApiError(0, { statusCode: 0, message: 'Sin conexión con el servidor' });
  }

  if (res.status === 401 && !opts.noRetry) {
    const session = await refreshSession();
    if (!session) {
      onSessionLost?.();
      throw await toError(res);
    }
    res = await rawRequest(path, opts);
  }
  if (!res.ok) throw await toError(res);
  return res;
}

export async function api<T>(path: string, opts: RequestOptions = {}): Promise<T> {
  const res = await send(path, opts);
  if (res.status === 204) return undefined as T;
  return (await res.json()) as T;
}

/**
 * Downloads a protected file (e.g. the Excel export) with the session token and saves it.
 * Returns the response headers so callers can read extras such as X-Export-Count.
 */
export async function apiDownload(path: string, query?: Query): Promise<Headers> {
  const res = await send(path, { query });
  const disposition = res.headers.get('Content-Disposition') ?? '';
  const filename = /filename="?([^";]+)"?/.exec(disposition)?.[1] ?? 'descarga';
  const url = URL.createObjectURL(await res.blob());
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  document.body.append(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
  return res.headers;
}

/** Fetches a protected binary (e.g. a device photo) and returns an object URL for <img src>. */
export async function apiBlobUrl(path: string): Promise<string> {
  const res = await send(path);
  return URL.createObjectURL(await res.blob());
}
