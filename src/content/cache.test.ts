import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  clearCachedLibrary,
  readCachedLibrary,
  writeCachedLibrary,
} from "./cache";
import { MemoryStorage } from "../test/memoryStorage";

const payload = { stories: [{ id: "demo" }], generalQuiz: [] };

beforeEach(() => {
  vi.stubGlobal("localStorage", new MemoryStorage());
});

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("library cache", () => {
  it("round-trips the last server payload", () => {
    expect(readCachedLibrary()).toBeNull();
    writeCachedLibrary(payload);
    expect(readCachedLibrary()).toEqual(payload);
    writeCachedLibrary({ stories: [], generalQuiz: [] });
    expect(readCachedLibrary()).toEqual({ stories: [], generalQuiz: [] });
  });

  it("treats malformed JSON as no cache", () => {
    localStorage.setItem("iqro.library.v1", "{not json");
    expect(readCachedLibrary()).toBeNull();
  });

  it("never throws when the device refuses to store data", () => {
    vi.stubGlobal("localStorage", new MemoryStorage(true));
    expect(() => writeCachedLibrary(payload)).not.toThrow();
    expect(readCachedLibrary()).toBeNull();
    expect(() => clearCachedLibrary()).not.toThrow();
  });

  it("is a no-op without localStorage", () => {
    vi.stubGlobal("localStorage", undefined);
    expect(readCachedLibrary()).toBeNull();
    expect(() => writeCachedLibrary(payload)).not.toThrow();
    expect(() => clearCachedLibrary()).not.toThrow();
  });
});
