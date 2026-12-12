import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import seed from "../../django/core/seed/library.json";
import { clearCachedLibrary, readCachedLibrary, writeCachedLibrary } from "./cache";
import { loadContent, loadPricing } from "./load";
import { isPremiumTheme, themeShopPrice } from "./premium";
import {
  applyLibrary,
  generalQuiz,
  stories,
  type AuthoredLibrary,
} from "./stories";
import { MemoryStorage } from "../test/memoryStorage";

const library = seed as unknown as AuthoredLibrary;
const paid = library.stories.find((story) => story.id === "kitty-bogi")!;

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

function cachedLibrary() {
  return readCachedLibrary() as AuthoredLibrary;
}

beforeEach(() => {
  vi.stubGlobal("localStorage", new MemoryStorage());
  applyLibrary(library);
});

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("loadContent", () => {
  it("replaces the catalogue with the API library and caches the payload", async () => {
    expect(readCachedLibrary()).toBeNull();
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
    expect(cachedLibrary().stories.map((story) => story.id)).toEqual([
      "api-kitob",
    ]);
  });

  it("hydrates the last server payload when the API is unavailable", async () => {
    writeCachedLibrary({ stories: [apiStory], generalQuiz: [] });
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => {
        throw new Error("offline");
      }),
    );
    await expect(loadContent()).resolves.toBe("cached");
    expect(stories.map((story) => story.id)).toEqual(["api-kitob"]);
  });

  it("boots from the cache without a request when the device is offline", async () => {
    writeCachedLibrary({ stories: [apiStory], generalQuiz: [] });
    const fetch = vi.fn(async () => jsonResponse({}));
    vi.stubGlobal("fetch", fetch);
    vi.stubGlobal("navigator", { onLine: false });
    await expect(loadContent()).resolves.toBe("cached");
    expect(fetch).not.toHaveBeenCalled();
    expect(stories.map((story) => story.id)).toEqual(["api-kitob"]);
  });

  it("stays empty when there is neither an API answer nor a cache", async () => {
    stories.length = 0;
    generalQuiz.length = 0;
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => {
        throw new Error("offline");
      }),
    );
    await expect(loadContent()).resolves.toBe("empty");
    expect(stories).toEqual([]);
    expect(generalQuiz).toEqual([]);
  });

  it("ignores a malformed cache instead of trusting it", async () => {
    stories.length = 0;
    localStorage.setItem("iqro.library.v1", "{not json");
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => jsonResponse({ stories: [{ id: "x" }], generalQuiz: [] })),
    );
    await expect(loadContent()).resolves.toBe("empty");
    expect(stories).toEqual([]);
  });

  it("keeps the cached library on an error or a malformed payload", async () => {
    writeCachedLibrary({ stories: [apiStory], generalQuiz: [] });
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => jsonResponse({}, 500)),
    );
    await expect(loadContent()).resolves.toBe("cached");
    vi.stubGlobal(
      "fetch",
      vi.fn(async () =>
        jsonResponse({ stories: [{ id: "x" }], generalQuiz: [] }),
      ),
    );
    await expect(loadContent()).resolves.toBe("cached");
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => jsonResponse({ stories: [], generalQuiz: [] })),
    );
    await expect(loadContent()).resolves.toBe("cached");
    expect(stories.map((story) => story.id)).toEqual(["api-kitob"]);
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

  it("keeps cached full text for the session but caches only the preview", async () => {
    writeCachedLibrary({ stories: [paid], generalQuiz: [] });
    const preview = {
      ...paid,
      locked: true,
      pageCount: paid.pages.length,
      pages: paid.pages.slice(0, 1),
      quiz: paid.quiz.map(({ id, prompt, options }) => ({
        id,
        prompt,
        options,
      })),
    };
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => jsonResponse({ stories: [preview], generalQuiz: [] })),
    );
    await expect(loadContent()).resolves.toBe("api");
    const story = stories.find((item) => item.id === "kitty-bogi")!;
    expect(story.locked).toBe(true);
    expect(story.pageCount).toBe(paid.pages.length);
    // The paywall still gates the book through entitlements, so the reader
    // keeps the copy already in memory instead of a one-page preview.
    expect(story.pages).toHaveLength(paid.pages.length);
    expect(story.quiz[0].answer).toBe(paid.quiz[0].answer);
    // The new answer — the one a visitor without a grant may see — replaces
    // the device cache, so paid pages do not linger after an expired session.
    const stored = cachedLibrary();
    expect(stored.stories[0].pages).toHaveLength(1);
    expect(JSON.stringify(stored)).not.toContain(paid.pages[1].text);
  });

  it("leaves the cache untouched when a request fails", async () => {
    writeCachedLibrary({ stories: [apiStory], generalQuiz: [] });
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => {
        throw new Error("offline");
      }),
    );
    await loadContent();
    expect(cachedLibrary().stories).toHaveLength(1);
    clearCachedLibrary();
    expect(readCachedLibrary()).toBeNull();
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
