import { applyLibrary, type AuthoredLibrary } from "./stories";
import { applyWorldPrices } from "./premium";
import { readCachedLibrary, writeCachedLibrary } from "./cache";

/**
 * Loads the library from the API before the app renders.
 *
 * Rendering only after this settles is deliberate: swapping the library while
 * a page is on screen would re-wrap the reader's text and re-deal the shelf.
 * Nothing is bundled, so the last payload the server sent is hydrated from the
 * browser cache first — that is what keeps already-opened books readable on an
 * offline reload. A failed fetch keeps that cache; a fresh answer replaces it.
 *
 * The API sleeps on a free Render instance, so a cold start can take half a
 * minute. The skeleton in index.html covers the wait, one retry rides out a
 * dropped connection, and the timeout is generous enough for a waking server
 * to answer instead of silently serving stale cached content.
 */
const TIMEOUT_MS = 9000;
const RETRY_DELAY_MS = 700;

const delay = (ms: number) =>
  new Promise((resolve) => setTimeout(resolve, ms));

async function getJson(path: string): Promise<unknown | null> {
  try {
    const response = await fetch(path, {
      credentials: "same-origin",
      headers: { Accept: "application/json" },
      ...(typeof AbortSignal.timeout === "function"
        ? { signal: AbortSignal.timeout(TIMEOUT_MS) }
        : {}),
    });
    if (!response.ok) return null;
    return await response.json();
  } catch {
    return null;
  }
}

/** GET with a single backoff retry; `null` means "keep the bundled copy". */
async function getJsonWithRetry(path: string): Promise<unknown | null> {
  const first = await getJson(path);
  if (first !== null) return first;
  await delay(RETRY_DELAY_MS);
  return getJson(path);
}

function isStory(value: unknown): boolean {
  if (!value || typeof value !== "object") return false;
  const story = value as Record<string, unknown>;
  return (
    typeof story.id === "string" &&
    typeof story.slug === "string" &&
    typeof story.title === "string" &&
    Array.isArray(story.age) &&
    story.age.length === 2 &&
    Array.isArray(story.pages) &&
    Array.isArray(story.quiz)
  );
}

function isLibrary(value: unknown): value is AuthoredLibrary {
  if (!value || typeof value !== "object") return false;
  const library = value as Record<string, unknown>;
  return (
    Array.isArray(library.stories) &&
    library.stories.length > 0 &&
    library.stories.every(isStory) &&
    Array.isArray(library.generalQuiz)
  );
}

export async function loadContent(): Promise<"api" | "cached" | "empty"> {
  let cached: AuthoredLibrary | null = null;
  const stored = readCachedLibrary();
  if (isLibrary(stored)) {
    cached = stored;
    applyLibrary(stored);
  }

  // A device that already knows it is offline should not spend the boot
  // timeout waiting for a request that cannot succeed.
  if (typeof navigator !== "undefined" && navigator.onLine === false)
    return cached ? "cached" : "empty";

  const data = await getJsonWithRetry("/api/content");
  if (!isLibrary(data)) return cached ? "cached" : "empty";
  applyLibrary(data);
  writeCachedLibrary(data);
  return "api";
}

function isPricing(value: unknown): boolean {
  if (!value || typeof value !== "object") return false;
  const pricing = value as Record<string, unknown>;
  return (
    Array.isArray(pricing.themes) &&
    pricing.themes.every(
      (row) =>
        !!row &&
        typeof row === "object" &&
        typeof (row as { id?: unknown }).id === "string" &&
        typeof (row as { price?: unknown }).price === "number",
    )
  );
}

/**
 * Loads the live world prices before the app renders.
 *
 * A staff member can price or free a world in the panel, and the theme sheet
 * must not flip a lock open or shut while the parent is looking at it.
 */
export async function loadPricing(): Promise<boolean> {
  const data = await getJsonWithRetry("/api/pricing");
  if (!isPricing(data)) return false;
  applyWorldPrices(
    (data as { themes: { id: string; price: number }[] }).themes,
  );
  return true;
}
