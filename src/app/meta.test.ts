import { describe, expect, it } from "vitest";
import { DEFAULT_DESCRIPTION, DEFAULT_IMAGE, SITE_URL, metaFor } from "./meta";

const story = {
  title: "Kitty Bog‘i",
  description: "Mushukchalar bog‘da sarguzashtga chiqadi.",
  cover: "/art/worlds/cover-kitty-bogi-v2.jpg",
};

describe("metaFor", () => {
  it("gives the landing page a stable canonical and social image", () => {
    const meta = metaFor("/");
    expect(meta.title).toContain("IdrokReads");
    expect(meta.canonical).toBe(`${SITE_URL}/`);
    expect(meta.image).toBe(`${SITE_URL}${DEFAULT_IMAGE}`);
    expect(meta.noindex).toBe(false);
  });

  it("titles public pages and keeps trailing slashes out of the canonical", () => {
    const meta = metaFor("/library/");
    expect(meta.title).toContain("Kutubxona");
    expect(meta.canonical).toBe(`${SITE_URL}/library`);
    expect(meta.description).not.toBe(DEFAULT_DESCRIPTION);
  });

  it("uses the story's own title, description and absolute cover", () => {
    const meta = metaFor("/story/kitty-bogi", story);
    expect(meta.title).toBe("Kitty Bog‘i — IdrokReads");
    expect(meta.description).toBe(story.description);
    expect(meta.canonical).toBe(`${SITE_URL}/story/kitty-bogi`);
    expect(meta.image).toBe(`${SITE_URL}${story.cover}`);
    expect(meta.noindex).toBe(false);
  });

  it("falls back to the default description when a story has none", () => {
    const meta = metaFor("/read/kitty-bogi", { ...story, description: "" });
    expect(meta.description).toBe(DEFAULT_DESCRIPTION);
  });

  it("marks private areas as noindex", () => {
    for (const path of [
      "/account",
      "/account/login",
      "/parent/dashboard",
      "/control",
      "/profile",
    ]) {
      expect(metaFor(path).noindex).toBe(true);
    }
  });

  it("marks unknown pages as not found and noindex", () => {
    const meta = metaFor("/does-not-exist");
    expect(meta.title).toContain("topilmadi");
    expect(meta.noindex).toBe(true);
  });

  it("does not invent a story title when no story is supplied", () => {
    const meta = metaFor("/story/kitty-bogi");
    expect(meta.title).not.toContain("Kitty");
    expect(meta.noindex).toBe(true);
  });
});
