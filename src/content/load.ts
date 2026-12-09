import { applyLibrary, type AuthoredLibrary } from "./stories";
import { applyWorldPrices } from "./premium";

/**
 * Loads the library from the API before the app renders.
 *
 * Rendering only after this settles is deliberate: swapping the library while
 * a page is on screen would re-wrap the reader's text and re-deal the shelf.
 * If the API is missing, slow or malformed, the bundled `library.json` stays
 * in place and the app boots exactly as it did before.
 */
const TIMEOUT_MS = 2500;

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

export async function loadContent(): Promise<"api" | "bundled"> {
  try {
    const response = await fetch("/api/content", {
      credentials: "same-origin",
      headers: { Accept: "application/json" },
      ...(typeof AbortSignal.timeout === "function"
        ? { signal: AbortSignal.timeout(TIMEOUT_MS) }
        : {}),
    });
    if (!response.ok) return "bundled";
    const data: unknown = await response.json();
    if (!isLibrary(data)) return "bundled";
    applyLibrary(data);
    return "api";
  } catch {
    return "bundled";
  }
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
 * A staff member can price or free a world in /control, and the theme sheet
 * must not flip a lock open or shut while the parent is looking at it.
 */
export async function loadPricing(): Promise<boolean> {
  try {
    const response = await fetch("/api/pricing", {
      credentials: "same-origin",
      headers: { Accept: "application/json" },
      ...(typeof AbortSignal.timeout === "function"
        ? { signal: AbortSignal.timeout(TIMEOUT_MS) }
        : {}),
    });
    if (!response.ok) return false;
    const data: unknown = await response.json();
    if (!isPricing(data)) return false;
    applyWorldPrices(
      (data as { themes: { id: string; price: number }[] }).themes,
    );
    return true;
  } catch {
    return false;
  }
}
