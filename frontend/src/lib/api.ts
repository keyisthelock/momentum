/**
 * API client. Same-origin `/api` (Vite proxies it in development; App Service serves both
 * in production), so the HTTP-only session cookie is sent automatically and no secret
 * ever lives in JavaScript. State-changing requests carry the CSRF token.
 */
export class ApiError extends Error {
  constructor(
    readonly status: number,
    readonly code: string,
    message: string,
    readonly details?: { path: string; message: string }[],
  ) {
    super(message);
  }
  fieldErrors(): Record<string, string> {
    return Object.fromEntries((this.details ?? []).map((d) => [d.path, d.message]));
  }
}

let csrfToken: string | null = null;
let csrfPromise: Promise<string> | null = null;

async function getCsrf(): Promise<string> {
  if (csrfToken) return csrfToken;
  csrfPromise ??= fetch('/api/auth/csrf', { credentials: 'same-origin' })
    .then((r) => r.json())
    .then((j: { csrfToken: string }) => (csrfToken = j.csrfToken))
    .finally(() => (csrfPromise = null));
  return csrfPromise;
}

type Listener = () => void;
const unauthorizedListeners = new Set<Listener>();
export const onUnauthorized = (l: Listener) => {
  unauthorizedListeners.add(l);
  return () => {
    unauthorizedListeners.delete(l);
  };
};

export async function api<T>(method: 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE', path: string, body?: unknown, retried = false): Promise<T> {
  const headers: Record<string, string> = {};
  if (body !== undefined) headers['content-type'] = 'application/json';
  if (method !== 'GET') headers['x-csrf-token'] = await getCsrf();
  let res: Response;
  try {
    res = await fetch(`/api${path}`, { method, headers, credentials: 'same-origin', body: body === undefined ? undefined : JSON.stringify(body) });
  } catch {
    throw new ApiError(0, 'network_error', 'Can’t reach Momentum. Check your connection and try again.');
  }
  if (res.status === 204) return undefined as T;
  const isJson = res.headers.get('content-type')?.includes('application/json');
  const data = isJson ? await res.json() : await res.text();
  if (!res.ok) {
    const err = (data as { error?: { code: string; message: string; details?: { path: string; message: string }[] } })?.error;
    if (res.status === 403 && err?.code === 'csrf_failed' && !retried) {
      csrfToken = null;
      return api<T>(method, path, body, true);
    }
    if (res.status === 401 && !path.startsWith('/auth/')) unauthorizedListeners.forEach((l) => l());
    throw new ApiError(res.status, err?.code ?? 'error', err?.message ?? `Request failed (${res.status})`, err?.details);
  }
  return data as T;
}

export const get = <T>(p: string) => api<T>('GET', p);
export const post = <T>(p: string, b?: unknown) => api<T>('POST', p, b ?? {});
export const put = <T>(p: string, b?: unknown) => api<T>('PUT', p, b ?? {});
export const patch = <T>(p: string, b?: unknown) => api<T>('PATCH', p, b ?? {});
export const del = <T>(p: string) => api<T>('DELETE', p);
export const resetCsrf = () => (csrfToken = null);
