/**
 * Minimal service-worker plumbing for the offline shell.
 *
 * The worker itself lives in `public/sw.js`; this module only registers it and
 * reports when a new build is waiting, so the UI can offer a reload instead of
 * swapping files under a child who is mid-story.
 */
const listeners = new Set<() => void>();
let waiting: ServiceWorker | null = null;
let reloading = false;

/** Requests that must always reach the network (progress, auth, content). */
export function shouldBypass(pathname: string): boolean {
  return pathname.startsWith("/api/");
}

export function isStaticPath(pathname: string): boolean {
  return (
    pathname.startsWith("/assets/") ||
    pathname.startsWith("/art/") ||
    pathname.startsWith("/worlds/") ||
    pathname.startsWith("/icons/")
  );
}

export function onUpdateAvailable(listener: () => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

export function updateWaiting(): boolean {
  return waiting !== null;
}

export function applyUpdate(): void {
  if (!waiting) return;
  reloading = true;
  waiting.postMessage({ type: "SKIP_WAITING" });
}

export async function registerServiceWorker(): Promise<void> {
  if (!("serviceWorker" in navigator)) return;
  try {
    const registration = await navigator.serviceWorker.register("/sw.js");
    const announce = () => {
      waiting = registration.waiting;
      if (waiting) listeners.forEach((listener) => listener());
    };
    if (registration.waiting) announce();
    registration.addEventListener("updatefound", () => {
      const installing = registration.installing;
      installing?.addEventListener("statechange", () => {
        if (installing.state === "installed" && navigator.serviceWorker.controller)
          announce();
      });
    });
    navigator.serviceWorker.addEventListener("controllerchange", () => {
      if (reloading) window.location.reload();
    });
  } catch {
    // A blocked or unsupported worker must never break the app.
  }
}
