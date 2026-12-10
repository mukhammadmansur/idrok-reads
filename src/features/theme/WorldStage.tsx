import { useLocation } from "react-router-dom";
import type { ThemeId } from "../../content";
import { useProgress } from "../../lib/context";
import { KittyRoom } from "./KittyRoom";
import styles from "./WorldStage.module.css";

/**
 * Photographed worlds still use a raster backdrop; the kitty world is drawn as
 * an inline room (`KittyRoom`) so the pink library stays light, crisp on every
 * screen and inspectable from the tests.
 */
const BACKDROPS: Record<Exclude<ThemeId, "classic" | "kitty">, string> = {
  forest: "/art/ambient-forest.webp",
  pirate: "/art/worlds/pirate-sea.jpg",
  cyber: "/art/worlds/space-nebula.jpg",
  ghost: "/art/worlds/ghost-sea.jpg",
};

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
        <img className={styles.backdrop} src={BACKDROPS[world]} alt="" />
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
