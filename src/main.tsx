import { StrictMode, Component, type ReactNode, type ErrorInfo } from "react";
import { createRoot } from "react-dom/client";
import { RouterProvider } from "react-router-dom";
import { router } from "./app/router";
import { loadContent, loadPricing } from "./content/load";
import { ProgressProvider } from "./lib/context";
import { preloadStorybookAvatars } from "./design-system/Avatar";
import "./styles/tokens.css";
import "./styles/global.css";

// Warm the browser cache with every photo avatar on boot, so the onboarding
// avatar picker renders instantly instead of popping in one by one.
preloadStorybookAvatars();

class ErrorBoundary extends Component<
  { children: ReactNode },
  { failed: boolean }
> {
  state = { failed: false };
  static getDerivedStateFromError() {
    return { failed: true };
  }
  componentDidCatch(error: Error, info: ErrorInfo) {
    console.error("IdrokReads UI error", error, info.componentStack);
  }
  render() {
    return this.state.failed ? (
      <main className="fatal-error">
        <h1>Sahifani qayta ochamizmi?</h1>
        <p>
          Kichik nosozlik yuz berdi. Saqlangan o‘qish jarayoning shu brauzerda
          qoladi.
        </p>
        <button className="button" onClick={() => window.location.reload()}>
          Sahifani yangilash
        </button>
      </main>
    ) : (
      this.props.children
    );
  }
}

// The library and the world prices come from the API so a staff edit reaches
// the site without a rebuild; the last payload the server allowed this browser
// to see is the offline fallback. Rendering waits for both so no page ever
// re-wraps after it is shown.
void Promise.all([loadContent(), loadPricing()]).finally(() => {
  createRoot(document.getElementById("root")!).render(
    <StrictMode>
      <ErrorBoundary>
        <ProgressProvider>
          <RouterProvider router={router} />
        </ProgressProvider>
      </ErrorBoundary>
    </StrictMode>,
  );
});
