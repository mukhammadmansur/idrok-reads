/**
 * A `localStorage` stand-in for unit tests.
 *
 * Vitest runs in Node, where the real API is absent; the cache helpers must
 * also survive a device that refuses to store anything, which `failWrites`
 * simulates (private mode / quota).
 */
export class MemoryStorage {
  private data = new Map<string, string>();

  constructor(private readonly failWrites = false) {}

  get length() {
    return this.data.size;
  }

  getItem(key: string): string | null {
    return this.data.has(key) ? this.data.get(key)! : null;
  }

  setItem(key: string, value: string): void {
    if (this.failWrites) throw new Error("QuotaExceededError");
    this.data.set(key, String(value));
  }

  removeItem(key: string): void {
    this.data.delete(key);
  }

  clear(): void {
    this.data.clear();
  }
}
