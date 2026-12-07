// A small stale-while-revalidate copy of data that changes rarely, so the Home page can draw at once.
const PREFIX = "safar.cache.v1.";

export type Cached<T> = { t: number; v: T };

export function readCache<T>(key: string): Cached<T> | undefined {
  try {
    const raw = localStorage.getItem(PREFIX + key);
    return raw ? (JSON.parse(raw) as Cached<T>) : undefined;
  } catch {
    return undefined;
  }
}

export function writeCache<T>(key: string, v: T) {
  try {
    localStorage.setItem(PREFIX + key, JSON.stringify({ t: Date.now(), v }));
  } catch {
    /* storage full or unavailable: the next visit just loads from the network */
  }
}
