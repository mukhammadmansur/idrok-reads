/**
 * The last library payload the server sent this browser.
 *
 * No story text ships in the JS bundle, so an offline reload has to fall back
 * to something already on the device. The API filters by entitlement before it
 * answers, which means the cache holds exactly what this reader was allowed to
 * see: full text after a grant, a one-page preview otherwise. A failed fetch
 * never wipes it, and a fresh answer replaces it (so an expired grant removes
 * the paid pages from the device on the next successful load).
 */
const KEY = "iqro.library.v1";

export function readCachedLibrary(): unknown | null {
  try {
    if (typeof localStorage === "undefined") return null;
    const raw = localStorage.getItem(KEY);
    return raw ? JSON.parse(raw) : null;
  } catch {
    return null;
  }
}

export function writeCachedLibrary(payload: unknown): void {
  try {
    if (typeof localStorage === "undefined") return;
    localStorage.setItem(KEY, JSON.stringify(payload));
  } catch {
    // Private mode, quota, or a serialization failure: the API content is
    // still in memory, so the current visit works and only offline reload
    // loses its fallback.
  }
}

export function clearCachedLibrary(): void {
  try {
    if (typeof localStorage === "undefined") return;
    localStorage.removeItem(KEY);
  } catch {
    // ignore
  }
}
