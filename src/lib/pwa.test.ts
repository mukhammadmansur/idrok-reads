import { describe, expect, it } from "vitest";
import { isStaticPath, shouldBypass } from "./pwa";

describe("service worker routing", () => {
  it("never lets the worker intercept API calls", () => {
    expect(shouldBypass("/api/content")).toBe(true);
    expect(shouldBypass("/api/progress")).toBe(true);
    expect(shouldBypass("/library")).toBe(false);
    expect(shouldBypass("/")).toBe(false);
  });

  it("treats built assets and artwork as cacheable static paths", () => {
    for (const path of [
      "/assets/index-abc.js",
      "/art/worlds/cover-oy-dosti-v2.jpg",
      "/worlds/classic.webp",
      "/icons/icon-192.png",
    ]) {
      expect(isStaticPath(path)).toBe(true);
    }
    expect(isStaticPath("/library")).toBe(false);
    expect(isStaticPath("/sw.js")).toBe(false);
  });
});
