import {
  fetchWithSWR,
  getCached,
  getRoutePrefetchKeys,
  invalidateCache,
  prefetchCached,
  runBackgroundSync,
  setCached,
} from './cache';

// In-memory bearer token only (never written to localStorage/sessionStorage)
let memoryToken: string | null = null;

export function setMemoryToken(token: string | null) {
  memoryToken = token;
}

export function getMemoryToken(): string | null {
  return memoryToken;
}

export class ApiError extends Error {
  code: string;
  status: number;
  fields?: Record<string, string>;

  constructor(message: string, status: number, code = 'API_ERROR', fields?: Record<string, string>) {
    super(message);
    this.status = status;
    this.code = code;
    this.fields = fields;
  }
}

let onUnauthorizedCallback: (() => void) | null = null;

export function setUnauthorizedHandler(cb: () => void) {
  onUnauthorizedCallback = cb;
}

export async function apiRequest<T>(
  url: string,
  options: RequestInit = {},
): Promise<T> {
  const headers = new Headers(options.headers || {});
  if (!headers.has('Content-Type') && options.body && !(options.body instanceof FormData)) {
    headers.set('Content-Type', 'application/json');
  }
  headers.set('X-Requested-With', 'XMLHttpRequest');
  if (memoryToken) {
    headers.set('Authorization', `Bearer ${memoryToken}`);
  }

  const res = await fetch(url, {
    ...options,
    headers,
    credentials: 'include',
  });

  const contentType = res.headers.get('content-type') || '';
  if (!contentType.includes('application/json')) {
    if (!res.ok) {
      if (res.status === 401 && onUnauthorizedCallback) onUnauthorizedCallback();
      throw new ApiError(`Request failed (${res.status})`, res.status);
    }
    return (await res.text()) as unknown as T;
  }

  const payload = await res.json();
  if (!res.ok) {
    if (res.status === 401 && onUnauthorizedCallback && !url.includes('/api/auth/')) {
      onUnauthorizedCallback();
    }
    const errObj = payload?.error;
    throw new ApiError(
      errObj?.message || `Request failed (${res.status})`,
      res.status,
      errObj?.code || 'API_ERROR',
      errObj?.fields,
    );
  }
  return payload.data as T;
}

export function getCachedApiData<T>(url: string): T | null {
  return getCached<T>(url)?.data ?? null;
}

export function setCachedApiData<T>(url: string, data: T): void {
  setCached(url, data);
}

export async function cachedApiRequest<T>(
  url: string,
  options: {
    staleMs?: number;
    maxAgeMs?: number;
    force?: boolean;
    onData?: (data: T, fromCache: boolean) => void;
  } = {},
): Promise<T> {
  return fetchWithSWR<T>(url, () => apiRequest<T>(url), options);
}

export function invalidateApiCache(prefixes: string[]) {
  invalidateCache(prefixes);
}

export function triggerBackgroundSync(extraUrls: string[] = []): Promise<void> {
  return runBackgroundSync(<T,>(url: string) => apiRequest<T>(url), extraUrls);
}

export function prefetchRouteData(path: string) {
  const keys = getRoutePrefetchKeys(path);
  for (const url of keys) {
    void prefetchCached(url, () => apiRequest(url));
  }
}

export async function downloadProtectedFile(url: string, filename: string, inline = false) {
  const headers = new Headers();
  headers.set('X-Requested-With', 'XMLHttpRequest');
  if (memoryToken) {
    headers.set('Authorization', `Bearer ${memoryToken}`);
  }
  const res = await fetch(url, { headers, credentials: 'include' });
  if (!res.ok) {
    throw new ApiError('Failed to download file', res.status);
  }
  const blob = await res.blob();
  const blobUrl = URL.createObjectURL(blob);
  if (inline) {
    const iframe = document.createElement('iframe');
    iframe.style.position = 'fixed';
    iframe.style.right = '0';
    iframe.style.bottom = '0';
    iframe.style.width = '0';
    iframe.style.height = '0';
    iframe.style.border = '0';
    iframe.src = blobUrl;
    document.body.appendChild(iframe);
    iframe.onload = () => {
      setTimeout(() => {
        iframe.contentWindow?.focus();
        iframe.contentWindow?.print();
      }, 250);
    };
    setTimeout(() => {
      URL.revokeObjectURL(blobUrl);
      iframe.remove();
    }, 60_000);
    return;
  }
  const a = document.createElement('a');
  a.href = blobUrl;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(blobUrl), 5000);
}
