import { Navigate, useLocation } from "react-router-dom";

/** Keep old bookmarks and selected-book links pointing at the home shelf. */
export function RewardsPage() {
  const location = useLocation();
  return <Navigate to={{ pathname: "/", search: location.search }} replace />;
}
