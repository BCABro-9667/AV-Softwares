// Two-tier SWR client cache (L1 memory + L2 localStorage) + non-sensitive preference cookies
// Never stores authentication tokens, passwords, or private secrets.

export interface CacheEntry<T> {
  data: T;
  updatedAt: number;
}

export interface StorageLike {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
  removeItem(key: string): void;
  key(index: number): string | null;
  readonly length: number;
}

export interface CookieAdapter {
  read(): string;
  write(cookieStr: string): void;
}

const CACHE_PREFIX = 'avq_swr_v1:';
const PREF_PREFIX = 'avq_pref_v1:';
const DEFAULT_STALE_MS = 20_000;
const DEFAULT_MAX_AGE_MS = 15 * 60_000;

let activeNamespace = 'anon';
const memoryCache = new Map<string, CacheEntry<unknown>>();
const inflightRequests = new Map<string, Promise<unknown>>();
const keyListeners = new Map<string, Set<(data: unknown) => void>>();

let customStorage: StorageLike | null | undefined = undefined;
let customCookie: CookieAdapter | null | undefined = undefined;

export function __setCacheAdaptersForTest(
  storage: StorageLike | null | undefined,
  cookie: CookieAdapter | null | undefined,
) {
  customStorage = storage;
  customCookie = cookie;
}

function getStorage(): StorageLike | null {
  if (customStorage !== undefined) return customStorage;
  try {
    if (typeof window !== 'undefined' && window.localStorage) {
      return window.localStorage;
    }
  } catch {}
  return null;
}

function getCookieAdapter(): CookieAdapter | null {
  if (customCookie !== undefined) return customCookie;
  if (typeof document !== 'undefined') {
    return {
      read: () => document.cookie || '',
      write: (str: string) => {
        document.cookie = str;
      },
    };
  }
  return null;
}

function isSecureContext(): boolean {
  try {
    return typeof window !== 'undefined' && window.location?.protocol === 'https:';
  } catch {
    return false;
  }
}

export function getCookie(name: string): string | null {
  const adapter = getCookieAdapter();
  if (!adapter) return null;
  const raw = adapter.read();
  if (!raw) return null;
  const target = `${encodeURIComponent(name)}=`;
  const parts = raw.split(';');
  for (const part of parts) {
    const trimmed = part.trim();
    if (trimmed.startsWith(target)) {
      try {
        return decodeURIComponent(trimmed.slice(target.length));
      } catch {
        return trimmed.slice(target.length);
      }
    }
  }
  return null;
}

export function setCookie(name: string, value: string, maxAgeSeconds = 365 * 24 * 60 * 60) {
  const adapter = getCookieAdapter();
  if (!adapter) return;
  const secure = isSecureContext() ? '; Secure' : '';
  adapter.write(
    `${encodeURIComponent(name)}=${encodeURIComponent(value)}; path=/; max-age=${maxAgeSeconds}; SameSite=Lax${secure}`,
  );
}

export function deleteCookie(name: string) {
  const adapter = getCookieAdapter();
  if (!adapter) return;
  adapter.write(`${encodeURIComponent(name)}=; path=/; max-age=0; SameSite=Lax`);
}

// Non-sensitive UI & navigation preferences persisted in both Cookie + localStorage
export function getPref(key: string, fallback = ''): string {
  const cookieVal = getCookie(key);
  if (cookieVal !== null && cookieVal !== '') return cookieVal;
  const storage = getStorage();
  if (storage) {
    try {
      const lsVal = storage.getItem(`${PREF_PREFIX}${key}`) ?? storage.getItem(key);
      if (lsVal !== null && lsVal !== '') return lsVal;
    } catch {}
  }
  return fallback;
}

export function setPref(key: string, value: string) {
  setCookie(key, value);
  const storage = getStorage();
  if (storage) {
    try {
      storage.setItem(`${PREF_PREFIX}${key}`, value);
      storage.setItem(key, value);
    } catch {}
  }
}

export function removePref(key: string) {
  deleteCookie(key);
  const storage = getStorage();
  if (storage) {
    try {
      storage.removeItem(`${PREF_PREFIX}${key}`);
      storage.removeItem(key);
    } catch {}
  }
}

function scopedKey(key: string): string {
  return `${CACHE_PREFIX}${activeNamespace}:${key}`;
}

export function setCacheNamespace(userId: string | null | undefined) {
  const next = userId?.trim() || 'anon';
  if (next !== activeNamespace) {
    memoryCache.clear();
    inflightRequests.clear();
    activeNamespace = next;
  }
}

function evictOldestStorageEntries(storage: StorageLike, count = 8) {
  const entries: Array<{ key: string; updatedAt: number }> = [];
  for (let i = 0; i < storage.length; i++) {
    const k = storage.key(i);
    if (!k || !k.startsWith(CACHE_PREFIX)) continue;
    try {
      const parsed = JSON.parse(storage.getItem(k) || '{}') as Partial<CacheEntry<unknown>>;
      entries.push({ key: k, updatedAt: typeof parsed.updatedAt === 'number' ? parsed.updatedAt : 0 });
    } catch {
      entries.push({ key: k, updatedAt: 0 });
    }
  }
  entries.sort((a, b) => a.updatedAt - b.updatedAt);
  for (const item of entries.slice(0, count)) {
    try {
      storage.removeItem(item.key);
    } catch {}
  }
}

export function getCached<T>(
  key: string,
  opts: { staleMs?: number; maxAgeMs?: number; now?: number } = {},
): { data: T; updatedAt: number; isStale: boolean } | null {
  const staleMs = opts.staleMs ?? DEFAULT_STALE_MS;
  const maxAgeMs = opts.maxAgeMs ?? DEFAULT_MAX_AGE_MS;
  const now = opts.now ?? Date.now();
  const fullKey = scopedKey(key);

  let entry = memoryCache.get(fullKey) as CacheEntry<T> | undefined;
  if (!entry) {
    const storage = getStorage();
    if (storage) {
      try {
        const raw = storage.getItem(fullKey);
        if (raw) {
          const parsed = JSON.parse(raw) as CacheEntry<T>;
          if (parsed && typeof parsed.updatedAt === 'number' && 'data' in parsed) {
            entry = parsed;
            memoryCache.set(fullKey, parsed);
          }
        }
      } catch {}
    }
  }

  if (!entry) {
    // Cross-hydrate individual quotation record from cached list snapshots for 0ms navigation
    const qMatch = /^\/api\/quotations\/([^/?]+)$/.exec(key);
    if (qMatch && qMatch[1] !== 'new') {
      const targetId = qMatch[1];
      for (const listKey of ['/api/quotations?page=1&limit=20', '/api/quotations?limit=100']) {
        const listFullKey = scopedKey(listKey);
        const listMem = memoryCache.get(listFullKey) as
          | CacheEntry<{ items?: Array<{ id: string }> }>
          | undefined;
        let items = listMem?.data?.items;
        let updatedAt = listMem?.updatedAt ?? 0;
        if (!items) {
          const storage = getStorage();
          if (storage) {
            try {
              const raw = storage.getItem(listFullKey);
              if (raw) {
                const parsed = JSON.parse(raw) as CacheEntry<{ items?: Array<{ id: string }> }>;
                if (parsed?.data?.items && typeof parsed.updatedAt === 'number') {
                  items = parsed.data.items;
                  updatedAt = parsed.updatedAt;
                  memoryCache.set(listFullKey, parsed);
                }
              }
            } catch {}
          }
        }
        const matched = items?.find((it) => it.id === targetId);
        if (matched && now - updatedAt <= maxAgeMs) {
          return {
            data: matched as unknown as T,
            updatedAt,
            isStale: true, // Always revalidate in background to load activity logs
          };
        }
      }
    }
    return null;
  }
  const age = now - entry.updatedAt;
  if (age > maxAgeMs) {
    memoryCache.delete(fullKey);
    const storage = getStorage();
    try {
      storage?.removeItem(fullKey);
    } catch {}
    return null;
  }

  return {
    data: entry.data,
    updatedAt: entry.updatedAt,
    isStale: age > staleMs,
  };
}

export function setCached<T>(key: string, data: T, now = Date.now()) {
  const fullKey = scopedKey(key);
  const entry: CacheEntry<T> = { data, updatedAt: now };
  memoryCache.set(fullKey, entry);

  const storage = getStorage();
  if (storage) {
    const serialized = JSON.stringify(entry);
    // Avoid bloating localStorage with oversized single payloads (> 400KB)
    if (serialized.length < 400_000) {
      try {
        storage.setItem(fullKey, serialized);
      } catch {
        evictOldestStorageEntries(storage, 10);
        try {
          storage.setItem(fullKey, serialized);
        } catch {}
      }
    }
  }

  // Seed individual quotation L1 entries when list responses arrive (for instant zero-wait clicks)
  const maybeList = data as unknown as { items?: Array<{ id?: string }> } | null;
  if (
    key.startsWith('/api/quotations?') &&
    maybeList &&
    typeof maybeList === 'object' &&
    Array.isArray(maybeList.items)
  ) {
    for (const item of maybeList.items.slice(0, 20)) {
      if (item && typeof item.id === 'string') {
        const itemFullKey = scopedKey(`/api/quotations/${item.id}`);
        if (!memoryCache.has(itemFullKey)) {
          memoryCache.set(itemFullKey, { data: item, updatedAt: now });
        }
      }
    }
  }

  const listeners = keyListeners.get(fullKey);
  if (listeners) {
    for (const cb of listeners) {
      try {
        cb(data);
      } catch {}
    }
  }
}

export function subscribeCacheKey<T>(key: string, listener: (data: T) => void): () => void {
  const fullKey = scopedKey(key);
  let set = keyListeners.get(fullKey);
  if (!set) {
    set = new Set();
    keyListeners.set(fullKey, set);
  }
  const wrapped = listener as (data: unknown) => void;
  set.add(wrapped);
  return () => {
    set?.delete(wrapped);
    if (set && set.size === 0) {
      keyListeners.delete(fullKey);
    }
  };
}

export function invalidateCache(prefixes: string[]) {
  const prefixFull = `${CACHE_PREFIX}${activeNamespace}:`;
  for (const key of Array.from(memoryCache.keys())) {
    if (!key.startsWith(prefixFull)) continue;
    const shortKey = key.slice(prefixFull.length);
    if (prefixes.some((p) => shortKey.startsWith(p))) {
      memoryCache.delete(key);
    }
  }
  const storage = getStorage();
  if (storage) {
    const toRemove: string[] = [];
    for (let i = 0; i < storage.length; i++) {
      const k = storage.key(i);
      if (!k || !k.startsWith(prefixFull)) continue;
      const shortKey = k.slice(prefixFull.length);
      if (prefixes.some((p) => shortKey.startsWith(p))) {
        toRemove.push(k);
      }
    }
    for (const k of toRemove) {
      try {
        storage.removeItem(k);
      } catch {}
    }
  }
}

export function clearClientCache() {
  memoryCache.clear();
  inflightRequests.clear();
  const storage = getStorage();
  if (storage) {
    const toRemove: string[] = [];
    for (let i = 0; i < storage.length; i++) {
      const k = storage.key(i);
      if (k && k.startsWith(CACHE_PREFIX)) toRemove.push(k);
    }
    for (const k of toRemove) {
      try {
        storage.removeItem(k);
      } catch {}
    }
  }
  removePref('avq_last_route');
  removePref('avq_user_hint');
  deleteCookie('avq_last_sync');
}

export async function fetchWithSWR<T>(
  key: string,
  fetcher: () => Promise<T>,
  options: {
    staleMs?: number;
    maxAgeMs?: number;
    force?: boolean;
    onData?: (data: T, fromCache: boolean) => void;
  } = {},
): Promise<T> {
  const cached = options.force ? null : getCached<T>(key, options);
  let cachedJson = '';

  if (cached) {
    try {
      cachedJson = JSON.stringify(cached.data);
    } catch {}
    options.onData?.(cached.data, true);
  }

  const fullKey = scopedKey(key);
  let pending = inflightRequests.get(fullKey) as Promise<T> | undefined;
  if (!pending) {
    pending = fetcher()
      .then((fresh) => {
        setCached(key, fresh);
        return fresh;
      })
      .finally(() => {
        inflightRequests.delete(fullKey);
      });
    inflightRequests.set(fullKey, pending);
  }

  if (cached) {
    // Revalidate silently in background when cached snapshot exists
    pending
      .then((fresh) => {
        try {
          const nextJson = JSON.stringify(fresh);
          if (nextJson !== cachedJson) {
            options.onData?.(fresh, false);
          }
        } catch {
          options.onData?.(fresh, false);
        }
      })
      .catch(() => {
        // Keep displaying cached data silently if background sync fails
      });
    return cached.data;
  }

  const fresh = await pending;
  options.onData?.(fresh, false);
  return fresh;
}

export async function prefetchCached<T>(
  key: string,
  fetcher: () => Promise<T>,
  staleMs = DEFAULT_STALE_MS,
): Promise<void> {
  const existing = getCached<T>(key, { staleMs });
  if (existing && !existing.isStale) return;
  const fullKey = scopedKey(key);
  if (inflightRequests.has(fullKey)) return;

  const p = fetcher()
    .then((fresh) => {
      setCached(key, fresh);
      return fresh;
    })
    .catch(() => undefined)
    .finally(() => {
      inflightRequests.delete(fullKey);
    });
  inflightRequests.set(fullKey, p);
  await p;
}

export function getRoutePrefetchKeys(path: string): string[] {
  const clean = path.split('?')[0].replace(/\/+$/, '') || '/';
  if (clean === '/' || clean === '/dashboard') {
    return ['/api/dashboard/stats'];
  }
  if (clean === '/quotations') {
    return ['/api/quotations?page=1&limit=20', '/api/clients?limit=100'];
  }
  if (clean === '/quotations/new') {
    return [
      '/api/clients?limit=100',
      '/api/catalogue?active=1',
      '/api/templates',
      '/api/terms',
      '/api/settings',
    ];
  }
  if (clean === '/clients') {
    return ['/api/clients?sort=recent&page=1&limit=20'];
  }
  if (clean === '/catalogue') {
    return ['/api/catalogue'];
  }
  if (clean === '/templates') {
    return ['/api/templates', '/api/terms'];
  }
  if (clean === '/payments') {
    return ['/api/payments', '/api/expenses', '/api/quotations?limit=100'];
  }
  if (clean === '/settings') {
    return ['/api/settings'];
  }
  if (clean.startsWith('/quotations/')) {
    const parts = clean.slice('/quotations/'.length).split('/');
    const id = parts[0];
    if (id && id !== 'new') {
      return [`/api/quotations/${id}`, '/api/settings'];
    }
  }
  if (clean.startsWith('/clients/')) {
    const id = clean.slice('/clients/'.length);
    if (id) return [`/api/clients/${id}`];
  }
  return [];
}

const CORE_SYNC_URLS = [
  '/api/dashboard/stats',
  '/api/quotations?page=1&limit=20',
  '/api/quotations?limit=100',
  '/api/clients?sort=recent&page=1&limit=20',
  '/api/clients?limit=100',
  '/api/catalogue',
  '/api/catalogue?active=1',
  '/api/templates',
  '/api/terms',
  '/api/payments',
  '/api/expenses',
  '/api/settings',
];

export async function runBackgroundSync(
  fetcher: <T>(url: string) => Promise<T>,
  extraUrls: string[] = [],
): Promise<void> {
  if (typeof navigator !== 'undefined' && navigator.onLine === false) return;
  const urls = Array.from(new Set([...CORE_SYNC_URLS, ...extraUrls]));
  await Promise.allSettled(urls.map((url) => prefetchCached(url, () => fetcher(url))));
  setCookie('avq_last_sync', String(Date.now()), 7 * 24 * 60 * 60);
}
