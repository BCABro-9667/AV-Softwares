export const DEFAULT_UNITS = ['lot', 'nos', 'hrs', 'days', 'months', 'years', 'pcs'] as const;

const UNITS_STORAGE_KEY = 'avq_custom_units';
const UNIT_LISTENERS = new Set<() => void>();

export function normalizeUnitList(list: string[]): string[] {
  const seen = new Set<string>();
  const out: string[] = [];
  for (const raw of list) {
    const trimmed = raw.trim().slice(0, 30);
    if (!trimmed || seen.has(trimmed)) continue;
    seen.add(trimmed);
    out.push(trimmed);
  }
  return out.length > 0 ? out : [...DEFAULT_UNITS];
}

export function loadUnits(): string[] {
  try {
    if (typeof window !== 'undefined' && window.localStorage) {
      const raw = window.localStorage.getItem(UNITS_STORAGE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (Array.isArray(parsed)) {
          return normalizeUnitList(parsed.filter((v): v is string => typeof v === 'string'));
        }
      }
    }
  } catch {}
  return [...DEFAULT_UNITS];
}

export function saveUnits(units: string[]): string[] {
  const normalized = normalizeUnitList(units);
  try {
    if (typeof window !== 'undefined' && window.localStorage) {
      window.localStorage.setItem(UNITS_STORAGE_KEY, JSON.stringify(normalized));
    }
  } catch {}
  for (const cb of UNIT_LISTENERS) {
    try {
      cb();
    } catch {}
  }
  return normalized;
}

export function subscribeUnits(cb: () => void): () => void {
  UNIT_LISTENERS.add(cb);
  return () => {
    UNIT_LISTENERS.delete(cb);
  };
}

export function addUnitOption(current: string[], newUnit: string): string[] {
  const trimmed = newUnit.trim().slice(0, 30);
  if (!trimmed) return normalizeUnitList(current);
  if (current.includes(trimmed)) return normalizeUnitList(current);
  return normalizeUnitList([...current, trimmed]);
}

export function renameUnitOption(current: string[], oldUnit: string, nextUnit: string): string[] {
  const trimmed = nextUnit.trim().slice(0, 30);
  if (!trimmed) return normalizeUnitList(current);
  const replaced = current.map((u) => (u === oldUnit ? trimmed : u));
  return normalizeUnitList(replaced);
}

export function removeUnitOption(current: string[], target: string): string[] {
  const filtered = current.filter((u) => u !== target);
  return filtered.length > 0 ? filtered : normalizeUnitList(current);
}
