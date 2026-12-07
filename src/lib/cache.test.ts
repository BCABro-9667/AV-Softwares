import assert from 'node:assert/strict';
import test from 'node:test';
import {
  __setCacheAdaptersForTest,
  clearClientCache,
  fetchWithSWR,
  getCached,
  getCookie,
  getPref,
  getRoutePrefetchKeys,
  invalidateCache,
  setCached,
  setCacheNamespace,
  setCookie,
  setPref,
  subscribeCacheKey,
  type CookieAdapter,
  type StorageLike,
} from './cache';

function createMemoryStorage(): StorageLike {
  const map = new Map<string, string>();
  return {
    getItem: (k) => (map.has(k) ? map.get(k)! : null),
    setItem: (k, v) => {
      map.set(k, v);
    },
    removeItem: (k) => {
      map.delete(k);
    },
    key: (idx) => Array.from(map.keys())[idx] ?? null,
    get length() {
      return map.size;
    },
  };
}

function createMemoryCookies(): CookieAdapter {
  const jar = new Map<string, string>();
  return {
    read: () =>
      Array.from(jar.entries())
        .map(([k, v]) => `${k}=${v}`)
        .join('; '),
    write: (str) => {
      const firstPart = str.split(';')[0] ?? '';
      const eq = firstPart.indexOf('=');
      if (eq === -1) return;
      const k = firstPart.slice(0, eq).trim();
      const v = firstPart.slice(eq + 1).trim();
      if (str.includes('max-age=0')) {
        jar.delete(k);
      } else {
        jar.set(k, v);
      }
    },
  };
}

test('preference cookies and localStorage stay synchronized', () => {
  const storage = createMemoryStorage();
  const cookies = createMemoryCookies();
  __setCacheAdaptersForTest(storage, cookies);

  setCookie('avq_last_sync', '1700000000');
  assert.equal(getCookie('avq_last_sync'), '1700000000');

  setPref('avq_theme', 'dark');
  assert.equal(getPref('avq_theme'), 'dark');
  assert.equal(getCookie('avq_theme'), 'dark');
  assert.equal(storage.getItem('avq_theme'), 'dark');

  __setCacheAdaptersForTest(undefined, undefined);
});

test('L1+L2 SWR cache persists, expires, invalidates by prefix, and notifies subscribers', () => {
  const storage = createMemoryStorage();
  const cookies = createMemoryCookies();
  __setCacheAdaptersForTest(storage, cookies);
  clearClientCache();
  setCacheNamespace('avdhesh');

  let observed: unknown = null;
  const unsub = subscribeCacheKey<{ count: number }>('/api/dashboard/stats', (val) => {
    observed = val;
  });

  setCached('/api/dashboard/stats', { count: 6 }, 1_000);
  assert.deepEqual(observed, { count: 6 });

  const freshHit = getCached<{ count: number }>('/api/dashboard/stats', {
    staleMs: 20_000,
    maxAgeMs: 60_000,
    now: 5_000,
  });
  assert.ok(freshHit);
  assert.equal(freshHit.isStale, false);
  assert.deepEqual(freshHit.data, { count: 6 });

  const staleHit = getCached<{ count: number }>('/api/dashboard/stats', {
    staleMs: 20_000,
    maxAgeMs: 60_000,
    now: 30_000,
  });
  assert.ok(staleHit);
  assert.equal(staleHit.isStale, true);

  setCached('/api/quotations?page=1', { items: [1, 2] }, 1_000);
  invalidateCache(['/api/quotations']);
  assert.equal(getCached('/api/quotations?page=1', { now: 2_000 }), null);
  assert.ok(getCached('/api/dashboard/stats', { now: 2_000 }));

  clearClientCache();
  assert.equal(getCached('/api/dashboard/stats', { now: 2_000 }), null);
  unsub();
  __setCacheAdaptersForTest(undefined, undefined);
});

test('fetchWithSWR serves cached snapshot immediately and revalidates in background', async () => {
  const storage = createMemoryStorage();
  const cookies = createMemoryCookies();
  __setCacheAdaptersForTest(storage, cookies);
  clearClientCache();
  setCacheNamespace('avdhesh');

  setCached('/api/clients', { items: ['OldClient'] }, Date.now());

  const events: Array<{ data: { items: string[] }; fromCache: boolean }> = [];
  let resolveNetwork!: (val: { items: string[] }) => void;
  const networkPromise = new Promise<{ items: string[] }>((res) => {
    resolveNetwork = res;
  });

  const immediate = await fetchWithSWR<{ items: string[] }>(
    '/api/clients',
    () => networkPromise,
    {
      onData: (data, fromCache) => events.push({ data, fromCache }),
    },
  );

  assert.deepEqual(immediate, { items: ['OldClient'] });
  assert.equal(events.length, 1);
  assert.equal(events[0].fromCache, true);

  resolveNetwork({ items: ['OldClient', 'NewClient'] });
  await new Promise((r) => setTimeout(r, 15));

  assert.equal(events.length, 2);
  assert.equal(events[1].fromCache, false);
  assert.deepEqual(events[1].data, { items: ['OldClient', 'NewClient'] });

  assert.ok(getRoutePrefetchKeys('/quotations').includes('/api/quotations?page=1&limit=20'));

  clearClientCache();
  __setCacheAdaptersForTest(undefined, undefined);
});

test('cross-hydrates individual quotation detail from cached list snapshot', () => {
  const storage = createMemoryStorage();
  const cookies = createMemoryCookies();
  __setCacheAdaptersForTest(storage, cookies);
  clearClientCache();
  setCacheNamespace('avdhesh');

  const now = Date.now();
  setCached('/api/quotations?page=1&limit=20', {
    items: [{ id: 'quo-42', number: 'AVQ-2026-042', projectName: 'Cloud Migration' }],
    total: 1,
  }, now);

  const hit = getCached<{ id: string; number: string }>('/api/quotations/quo-42', { now: now + 100 });
  assert.ok(hit);
  assert.equal(hit.data.number, 'AVQ-2026-042');

  clearClientCache();
  __setCacheAdaptersForTest(undefined, undefined);
});

