import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import bundled from "./library.json";
import { loadContent, loadPricing } from "./load";
import { isPremiumTheme, themeShopPrice } from "./premium";
import {
  applyLibrary,
  generalQuiz,
  stories,
  type AuthoredLibrary,
} from "./stories";

const apiStory = {
  id: "api-kitob",
  slug: "api-kitob",
  title: "API kitob",
  subtitle: "",
  description: "",
  author: "Aziza",
  cover: "/art/api.webp",
  age: [4, 8],
  minutes: 3,
  category: "Ertak",
  reward: "",
  premium: false,
  status: "published",
  pages: [{ text: "Birinchi sahifa", image: "", alt: "" }],
  quiz: [],
};

function jsonResponse(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json" },
  });
}

beforeEach(() => {
  applyLibrary(bundled as unknown as AuthoredLibrary);
});

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("loadContent", () => {
  it("replaces the bundled library with the API library", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () =>
        jsonResponse({
          stories: [apiStory],
          generalQuiz: [
            {
              id: "g1",
              prompt: "Savol?",
              options: ["a", "b"],
              answer: 0,
              explanation: "",
            },
          ],
        }),
      ),
    );
    await expect(loadContent()).resolves.toBe("api");
    expect(stories.map((story) => story.id)).toEqual(["api-kitob"]);
    expect(stories[0].pages[0].id).toBe("api-kitob-0");
    expect(stories[0].age).toEqual([4, 8]);
    expect(generalQuiz).toHaveLength(1);
  });

  it("keeps the bundled library when the API is unavailable", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => {
        throw new Error("offline");
      }),
    );
    const before = stories.map((story) => story.id);
    await expect(loadContent()).resolves.toBe("bundled");
    expect(stories.map((story) => story.id)).toEqual(before);
  });

  it("keeps the bundled library on an error or a malformed payload", async () => {
    const before = stories.map((story) => story.id);
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => jsonResponse({}, 500)),
    );
    await expect(loadContent()).resolves.toBe("bundled");
    vi.stubGlobal(
      "fetch",
      vi.fn(async () =>
        jsonResponse({ stories: [{ id: "x" }], generalQuiz: [] }),
      ),
    );
    await expect(loadContent()).resolves.toBe("bundled");
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => jsonResponse({ stories: [], generalQuiz: [] })),
    );
    await expect(loadContent()).resolves.toBe("bundled");
    expect(stories.map((story) => story.id)).toEqual(before);
  });

  it("drops drafts the API sends and keeps the published ones", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () =>
        jsonResponse({
          stories: [
            apiStory,
            { ...apiStory, id: "qoralama", slug: "qoralama", status: "draft" },
          ],
          generalQuiz: [],
        }),
      ),
    );
    await expect(loadContent()).resolves.toBe("api");
    expect(stories.map((story) => story.id)).toEqual(["api-kitob"]);
  });

  it("keeps the bundled text when the API sends a locked preview", async () => {
    const bundledPaid = stories.find((story) => story.id === "kitty-bogi")!;
    const preview = {
      ...bundledPaid,
      locked: true,
      pageCount: bundledPaid.pages.length,
      pages: bundledPaid.pages.slice(0, 1),
      quiz: bundledPaid.quiz.map(({ id, prompt, options }) => ({
        id,
        prompt,
        options,
      })),
    };
    vi.stubGlobal(
      "fetch",
      vi.fn(async () =>
        jsonResponse({ stories: [preview], generalQuiz: [] }),
      ),
    );
    await expect(loadContent()).resolves.toBe("api");
    const story = stories.find((item) => item.id === "kitty-bogi")!;
    expect(story.locked).toBe(true);
    expect(story.pageCount).toBe(bundledPaid.pages.length);
    // The paywall still gates the book through entitlements, so the reader
    // keeps the copy already in memory instead of a one-page preview.
    expect(story.pages).toHaveLength(bundledPaid.pages.length);
    expect(story.quiz[0].answer).toBe(bundledPaid.quiz[0].answer);
  });
});

describe("loadPricing", () => {
  it("follows the live world prices", async () => {
    // Before the API answers, the shipped premium worlds are the fallback.
    expect(isPremiumTheme("kitty")).toBe(true);
    expect(isPremiumTheme("cyber")).toBe(false);
    vi.stubGlobal(
      "fetch",
      vi.fn(async () =>
        jsonResponse({
          plans: [],
          themes: [
            { id: "magic", name: "O‘rmon olami", price: 7000 },
            { id: "cyber", name: "Kosmos olami", price: 12000 },
            { id: "kitty", name: "Pushti mushukcha", price: 15000 },
          ],
        }),
      ),
    );
    await expect(loadPricing()).resolves.toBe(true);
    // Staff priced a free world and re-priced a shipped one. The API calls the
    // forest world "magic"; the app keeps using its own id.
    expect(isPremiumTheme("cyber")).toBe(true);
    expect(isPremiumTheme("forest")).toBe(true);
    expect(themeShopPrice("forest")).toBe(7000);
    expect(themeShopPrice("cyber")).toBe(12000);
    expect(themeShopPrice("kitty")).toBe(15000);
    // A world nobody priced any more is free.
    expect(isPremiumTheme("ghost")).toBe(false);
    expect(themeShopPrice("ghost")).toBe(0);
  });

  it("leaves the shipped prices alone when the API fails", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => {
        throw new Error("offline");
      }),
    );
    await expect(loadPricing()).resolves.toBe(false);
    // A failed request must not wipe the prices that are already on screen.
    expect(themeShopPrice("cyber")).toBe(12000);

    vi.stubGlobal(
      "fetch",
      vi.fn(async () => jsonResponse({ plans: [] })),
    );
    await expect(loadPricing()).resolves.toBe(false);
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => jsonResponse({}, 500)),
    );
    await expect(loadPricing()).resolves.toBe(false);
  });
});
