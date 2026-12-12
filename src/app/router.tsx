import { createBrowserRouter, Link, Navigate } from "react-router-dom";
import { ChildLayout } from "./layouts/ChildLayout";
import { RootLayout } from "./RootLayout";
import { RequireProfile } from "./RequireProfile";
import { NotFoundPage } from "./NotFoundPage";
import { HomePage } from "../features/home/HomePage";
import { LibraryPage } from "../features/library/LibraryPage";
import { StoryPage } from "../features/story/StoryPage";
import { ReaderPage } from "../features/reader/ReaderPage";
import { QuizLibraryPage } from "../features/quiz/QuizLibraryPage";
import { QuizPage } from "../features/quiz/QuizPage";
import { RewardsPage } from "../features/rewards/RewardsPage";
import { AccountPage } from "../features/account/AccountPage";
import { MyProfilePage } from "../features/profile/MyProfilePage";
import { ParentLayout } from "../features/parent/ParentLayout";
import { ParentGate } from "../features/parent/ParentGate";
import { ParentDashboard } from "../features/parent/ParentDashboard";
import { ParentChildrenTab } from "../features/parent/ParentChildrenTab";
import { ParentShopTab } from "../features/parent/ParentShopTab";
import { ParentNewsTab } from "../features/parent/ParentNewsTab";
import { ParentSettingsTab } from "../features/parent/ParentSettingsTab";
import { ParentLogin } from "../features/parent/ParentLogin";
import { AdminLayout } from "../features/control/AdminLayout";
import { ADMIN_PATH } from "../features/control/adminPath";
import { buttonClass } from "../design-system/Button";
import styles from "./RouteError.module.css";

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
    element: <AdminLayout />,
  },
]);
