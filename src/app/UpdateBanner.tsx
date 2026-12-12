import { useEffect, useState } from "react";
import { RefreshCw } from "lucide-react";
import { applyUpdate, onUpdateAvailable, registerServiceWorker } from "../lib/pwa";
import styles from "./UpdateBanner.module.css";

/**
 * "Yangi versiya tayyor" bar. It only appears when a worker is waiting, so a
 * deploy never reloads a child mid-story by itself.
 */
export function UpdateBanner() {
  const [ready, setReady] = useState(false);
  useEffect(() => {
    const unsubscribe = onUpdateAvailable(() => setReady(true));
    // Dev keeps HMR; only the built site registers the offline worker.
    if (import.meta.env.PROD) void registerServiceWorker();
    return unsubscribe;
  }, []);
  if (!ready) return null;
  return (
    <div className={styles.banner} role="status">
      <span>Yangi versiya tayyor.</span>
      <button type="button" className={styles.action} onClick={() => applyUpdate()}>
        <RefreshCw size={15} /> Yangilash
      </button>
    </div>
  );
}
