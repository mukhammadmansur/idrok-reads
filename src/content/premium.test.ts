import { describe, expect, it } from "vitest";
import { isPremiumStory, isStoryLocked } from "./premium";

const access = { premium: false, vip: false, ownedStories: [] as string[] };

describe("isPremiumStory", () => {
  it("falls back to the category for bundled entries", () => {
    expect(isPremiumStory({ category: "Premium" })).toBe(true);
    expect(isPremiumStory({ category: " premium " })).toBe(true);
    expect(isPremiumStory({ category: "Ertak" })).toBe(false);
  });

  it("trusts the server flag when the API sends one", () => {
    expect(isPremiumStory({ category: "Premium", premium: false })).toBe(false);
    expect(isPremiumStory({ category: "Ertak", premium: true })).toBe(true);
  });
});

describe("isStoryLocked", () => {
  const book = { id: "kitty-bogi", category: "Ertak", price: 0 };

  it("locks a book the staff panel marked premium", () => {
    expect(isStoryLocked({ ...book, premium: true }, access)).toBe(true);
    expect(
      isStoryLocked({ ...book, premium: true }, { ...access, premium: true }),
    ).toBe(false);
  });

  it("opens a book the family has a grant for, without any subscription", () => {
    expect(isStoryLocked({ ...book, premium: true }, access)).toBe(true);
    expect(
      isStoryLocked(
        { ...book, premium: true },
        { ...access, ownedStories: ["kitty-bogi"] },
      ),
    ).toBe(false);
  });

  it("keeps a priced book locked until it is granted or vip", () => {
    expect(isStoryLocked({ ...book, price: 19000 }, access)).toBe(true);
    expect(
      isStoryLocked({ ...book, price: 19000 }, { ...access, vip: true }),
    ).toBe(false);
  });

  it("never locks a free, non-premium book", () => {
    expect(isStoryLocked(book, access)).toBe(false);
  });
});
