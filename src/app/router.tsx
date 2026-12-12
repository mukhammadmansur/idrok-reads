import { Suspense, lazy } from "react";
import { createBrowserRouter, Link, Navigate } from "react-router-dom";
import { ChildLayout } from "./layouts/ChildLayout";
import { RootLayout } from "./RootLayout";
import { RequireProfile } from "./RequireProfile";
import { NotFoundPage } from "./NotFoundPage";
import { HomePage } from "../features/home/HomePage";
import { ADMIN_PATH } from "../features/control/adminPath";
import { LoadingScreen } from "./LoadingScreen";
import { buttonClass } from "../design-system/Button";
import styles from "./RouteError.module.css";

/**
 * Everything past the home screen is split into its own chunk. The shelf is
 * the first thing a visitor sees, so it stays in the entry bundle; the reader,
 * quiz, parent panel and staff control panel only download when opened. The
 * fallback lives in RootLayout's Suspense boundary.
 */
const LibraryPage = lazy(() =>
  import("../features/library/LibraryPage").then((m) => ({ default: m.LibraryPage })),
);
const StoryPage = lazy(() =>
  import("../features/story/StoryPage").then((m) => ({ default: m.StoryPage })),
);
const ReaderPage = lazy(() =>
  import("../features/reader/ReaderPage").then((m) => ({ default: m.ReaderPage })),
);
const QuizLibraryPage = lazy(() =>
  import("../features/quiz/QuizLibraryPage").then((m) => ({ default: m.QuizLibraryPage })),
);
const QuizPage = lazy(() =>
  import("../features/quiz/QuizPage").then((m) => ({ default: m.QuizPage })),
);
const RewardsPage = lazy(() =>
  import("../features/rewards/RewardsPage").then((m) => ({ default: m.RewardsPage })),
);
const AccountPage = lazy(() =>
  import("../features/account/AccountPage").then((m) => ({ default: m.AccountPage })),
);
const MyProfilePage = lazy(() =>
  import("../features/profile/MyProfilePage").then((m) => ({ default: m.MyProfilePage })),
);
const ParentLayout = lazy(() =>
  import("../features/parent/ParentLayout").then((m) => ({ default: m.ParentLayout })),
);
const ParentGate = lazy(() =>
  import("../features/parent/ParentGate").then((m) => ({ default: m.ParentGate })),
);
const ParentDashboard = lazy(() =>
  import("../features/parent/ParentDashboard").then((m) => ({ default: m.ParentDashboard })),
);
const ParentChildrenTab = lazy(() =>
  import("../features/parent/ParentChildrenTab").then((m) => ({ default: m.ParentChildrenTab })),
);
const ParentShopTab = lazy(() =>
  import("../features/parent/ParentShopTab").then((m) => ({ default: m.ParentShopTab })),
);
const ParentNewsTab = lazy(() =>
  import("../features/parent/ParentNewsTab").then((m) => ({ default: m.ParentNewsTab })),
);
const ParentSettingsTab = lazy(() =>
  import("../features/parent/ParentSettingsTab").then((m) => ({ default: m.ParentSettingsTab })),
);
const ParentLogin = lazy(() =>
  import("../features/parent/ParentLogin").then((m) => ({ default: m.ParentLogin })),
);
const AdminLayout = lazy(() =>
  import("../features/control/AdminLayout").then((m) => ({ default: m.AdminLayout })),
);

function RouteError() {
  return (
    <main className={styles.page}>
      <h1>Sahifa ochilmadi</h1>
      <p>
        Kichik nosozlik yuz berdi. Kutubxonaga qaytib, yana urinib ko‘ramiz.
      </p>
      <Link to="/" className={buttonClass({ size: "lg" })}>
        Kutubxonaga qaytish
      </Link>
    </main>
  );
}

export const router = createBrowserRouter([
  {
    element: <RootLayout />,
    errorElement: <RouteError />,
    children: [
      {
        element: (
          <RequireProfile>
            <ChildLayout />
          </RequireProfile>
        ),
        children: [
          {
            index: true,
            element: <HomePage />,
          },
          {
            path: "library",
            element: <LibraryPage />,
          },
          {
            path: "story/:slug",
            element: <StoryPage />,
          },
          {
            path: "quiz",
            element: <QuizLibraryPage />,
          },
          {
            path: "quiz/:id",
            element: <QuizPage />,
          },
          {
            path: "rewards",
            element: <RewardsPage />,
          },
          { path: "account", element: <AccountPage /> },
          { path: "account/login", element: <AccountPage /> },
          { path: "account/register", element: <AccountPage /> },
          { path: "profile", element: <MyProfilePage /> },
        ],
      },
      {
        path: "read/:slug",
        element: (
          <RequireProfile>
            <ReaderPage />
          </RequireProfile>
        ),
      },
      {
        path: "parent",
        element: <ParentLayout />,
        children: [
          { path: "login", element: <ParentLogin /> },
          { path: "register", element: <ParentLogin /> },
          {
            element: <ParentGate />,
            children: [
              { index: true, element: <ParentDashboard /> },
              { path: "children", element: <ParentChildrenTab /> },
              { path: "shop", element: <ParentShopTab /> },
              { path: "news", element: <ParentNewsTab /> },
              { path: "settings", element: <ParentSettingsTab /> },
              {
                path: "account",
                element: <Navigate to="/parent/settings" replace />,
              },
              { path: "videos", element: <Navigate to="/parent" replace /> },
            ],
          },
          { path: "*", element: <Navigate to="/parent" replace /> },
        ],
      },
      { path: "*", element: <NotFoundPage /> },
    ],
  },
  {
    // The staff panel is a sibling of the app, not a page inside it: no
    // WorldStage artwork, no profile gate, no parental lock, and none of the
    // themed `:root` variables the child app relies on. The address is the only
    // way in — nothing in the public UI links here, and the former `/control`
    // path is deliberately absent so it lands on the 404 above like any typo.
    path: ADMIN_PATH,
    element: (
      <Suspense fallback={<LoadingScreen title="Panel ochilmoqda…" />}>
        <AdminLayout />
      </Suspense>
    ),
  },
]);
