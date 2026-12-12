const KEY = "iqro.from.v1";

export type BackOrigin = "home" | "library" | "world";

/**
 * Remember which hub the reader came from so back links can point somewhere
 * the child recognises. Hubs (Home bookshelf / Library) call this on mount; story,
 * quiz and reader pages read it back with `getBackOrigin()`.
 */
export function rememberBackOrigin(origin: BackOrigin) {
  try {
    sessionStorage.setItem(KEY, origin);
  } catch {
    // Storage may be unavailable (private mode) — the default still works.
  }
}

export function getBackOrigin(): BackOrigin {
  try {
    const origin = sessionStorage.getItem(KEY);
    return origin === "library" || origin === "world" ? origin : "home";
  } catch {
    return "home";
  }
}

/** Label + route for the back link that matches the origin. */
export function backDestination() {
  const origin = getBackOrigin();
  if (origin === "world")
    return { to: "/", label: "Javonimga qaytish" };
  return origin === "library"
    ? { to: "/library", label: "Kutubxonaga qaytish" }
    : { to: "/", label: "Bosh sahifaga qaytish" };
}
