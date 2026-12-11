import { useLocation } from "react-router-dom";
import { useProgress } from "../../lib/context";
import { KittyRoom } from "./KittyRoom";
import { WORLD_BACKDROP } from "./worldArt";
import styles from "./WorldStage.module.css";

export function WorldStage() {
  const { progress } = useProgress();
  const { pathname } = useLocation();
  const world = progress.theme;
  if (pathname.startsWith("/parent") || world === "classic") return null;

  return (
    <div className={styles.stage} data-world={world} aria-hidden="true">
      {world === "kitty" ? (
        <KittyRoom />
      ) : (
        <img className={styles.backdrop} src={WORLD_BACKDROP[world]} alt="" />
      )}
      <span className={styles.scrim} />
      {(world === "forest" || world === "cyber" || world === "kitty") && (
        <>
          <span className={`${styles.sparkle} ${styles.sparkleA}`} />
          <span className={`${styles.sparkle} ${styles.sparkleB}`} />
        </>
      )}
      {/* a shooting star only crosses the sky worlds — the mushukcha world is a room */}
      {(world === "forest" || world === "cyber") && (
        <span className={styles.shooting} />
      )}
      {world === "pirate" && <span className={styles.shimmer} />}
      {world === "ghost" && <span className={styles.fog} />}
    </div>
  );
}
