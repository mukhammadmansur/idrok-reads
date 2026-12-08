import { describe, it, expect } from "vitest";
import { shuffle } from "./shuffle";

// A tiny deterministic generator so the suite never depends on luck.
const seeded = (seed: number) => () => {
  seed = (seed * 1664525 + 1013904223) % 4294967296;
  return seed / 4294967296;
};

describe("shelf shuffle", () => {
  const books = Array.from({ length: 9 }, (_, i) => `kitob-${i}`);

  it("keeps every book exactly once and leaves the source alone", () => {
    const out = shuffle(books, seeded(7));
    expect(out).toHaveLength(books.length);
    expect([...out].sort()).toEqual([...books].sort());
    expect(books).toEqual(Array.from({ length: 9 }, (_, i) => `kitob-${i}`));
  });

  it("re-deals the shelf instead of repeating the authored order", () => {
    expect(shuffle(books, seeded(7))).not.toEqual(books);
    expect(shuffle(books, seeded(11))).not.toEqual(shuffle(books, seeded(7)));
  });

  it("is reproducible for one opening of the shelf", () => {
    expect(shuffle(books, seeded(7))).toEqual(shuffle(books, seeded(7)));
  });
});
