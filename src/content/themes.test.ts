import { describe, expect, it } from "vitest";
import {
  isDarkTheme,
  normalizeTheme,
  normalizeThemeIds,
  themeIds,
  themes,
  themeById,
} from "./themes";
import type { ThemeId } from "./types";

describe("theme registry", () => {
  it("lists every card the picker renders under a known id", () => {
    // A key missing from `themeIds` is silently dropped by `normalizeTheme`,
    // which looks exactly like "my choice did not save" after a reload.
    expect(themeIds).toEqual(themes.map((theme) => theme.id));
    expect(new Set(themeIds).size).toBe(themeIds.length);
    for (const id of [
      "classic",
      "forest",
      "cyber",
      "pirate",
      "kitty",
      "ghost",
    ] as ThemeId[]) {
      expect(themeIds).toContain(id);
      expect(themes.some((theme) => theme.id === id)).toBe(true);
    }
  });
  it("names each world once, in Uzbek, with a short shelf label", () => {
    const forest = themeById("forest");
    expect(forest.name).toBe("O‘rmon olami");
    expect(forest.short).toBe("O‘rmon");
    expect(forest.premium).toBeUndefined();
    expect(new Set(themes.map((theme) => theme.name)).size).toBe(themes.length);
    for (const theme of themes) {
      expect(theme.description.trim().length).toBeGreaterThan(20);
    }
  });
  it("keeps only the sky worlds dark", () => {
    expect(themeIds.filter(isDarkTheme)).toEqual(["cyber", "ghost"]);
  });
  it("falls back to the plain book for an unknown id", () => {
    expect(themeById("wizard").id).toBe("classic");
  });
});

describe("normalizeTheme", () => {
  it("accepts every shipped id", () => {
    for (const id of themeIds) expect(normalizeTheme(id)).toBe(id);
  });
  it("folds the server ids onto the shipped ones", () => {
    expect(normalizeTheme("magic")).toBe("forest");
    expect(normalizeTheme("ice")).toBe("pirate");
    expect(normalizeTheme("holo")).toBe("cyber");
  });
  it("rejects anything else instead of storing it", () => {
    for (const value of [
      undefined,
      null,
      42,
      "",
      "sehrgar",
      "O‘rmon",
      "FOREST",
    ])
      expect(normalizeTheme(value)).toBeNull();
  });
});

describe("normalizeThemeIds", () => {
  it("folds, filters and dedupes an entitlement list", () => {
    expect(normalizeThemeIds(["magic", "forest", "ghost", "nope", 7])).toEqual([
      "forest",
      "ghost",
    ]);
    expect(normalizeThemeIds([])).toEqual([]);
  });
});
