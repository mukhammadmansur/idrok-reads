import { describe, expect, it } from "vitest";
import { hasSmallVariant, imageSrcSet, smallImage } from "./images";
import { stories } from "./index";

/** Built by Vite's glob so the check runs in jsdom/unit tests without node:fs. */
const assets = new Set(
  Object.keys(import.meta.glob("/public/art/**/*-sm.*")).map((path) =>
    path.replace(/^\/public/, ""),
  ),
);

describe("responsive image helpers", () => {
  it("recognises local artwork and builds a 480px sibling", () => {
    expect(hasSmallVariant("/art/worlds/cover-oy-dosti-v2.jpg")).toBe(true);
    expect(smallImage("/art/worlds/cover-oy-dosti-v2.jpg")).toBe(
      "/art/worlds/cover-oy-dosti-v2-sm.jpg",
    );
    expect(smallImage("/worlds/classic.webp")).toBe("/worlds/classic-sm.webp");
    expect(imageSrcSet("/worlds/classic.webp")).toBe(
      "/worlds/classic-sm.webp 480w, /worlds/classic.webp 1100w",
    );
  });

  it("passes remote and non-artwork urls through untouched", () => {
    const remote = "https://i.ytimg.com/vi/abc/maxresdefault.jpg";
    expect(hasSmallVariant(remote)).toBe(false);
    expect(smallImage(remote)).toBe(remote);
    expect(imageSrcSet(remote)).toBeUndefined();
    expect(imageSrcSet("/icons/icon-192.png")).toBeUndefined();
    expect(imageSrcSet("/art/nested/not-an-image.txt")).toBeUndefined();
  });

  it("ships a sibling file for every story cover and page image", () => {
    const referenced = new Set<string>();
    for (const story of stories) {
      if (story.cover) referenced.add(story.cover);
      for (const page of story.pages) {
        if (page.image) referenced.add(page.image);
      }
    }
    const missing = [...referenced]
      .filter((src) => hasSmallVariant(src))
      .filter((src) => !assets.has(smallImage(src)));
    expect(missing).toEqual([]);
  });
});
