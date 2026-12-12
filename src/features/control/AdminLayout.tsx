import { useEffect, useRef } from "react";
import { ControlPage } from "./ControlPage";
import { setAdminScope } from "./adminRoot";
import styles from "./AdminLayout.module.css";

/**
 * The frame around the staff panel.
 *
 * This route sits OUTSIDE `RootLayout` on purpose. The app shell mounts
 * `WorldStage` (themed artwork), gates on the family profile, locks the parent
 * area and forces a password change — all of which are child-app concerns, and
 * none of which should ever run for a staff-only page. Here there is only the
 * neutral token scope, a `data-admin` flag that lets `global.css` hold the body
 * colour steady, and a `noindex` tag so a shared link never surfaces in search.
 */
export function AdminLayout() {
  const host = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const root = document.documentElement;
    root.dataset.admin = "on";
    setAdminScope(host.current);
    const meta = document.createElement("meta");
    meta.name = "robots";
    meta.content = "noindex, nofollow";
    document.head.append(meta);
    return () => {
      delete root.dataset.admin;
      setAdminScope(null);
      meta.remove();
    };
  }, []);

  return (
    <div className={styles.scope} data-panel="" ref={host}>
      <ControlPage />
    </div>
  );
}
