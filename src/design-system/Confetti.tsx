import type { CSSProperties } from "react";
import styles from "./Confetti.module.css";

/**
 * Lightweight CSS confetti — a child-friendly celebration layer used on
 * story and quiz completion screens. Pure CSS, no dependencies.
 */
export function Confetti({ count = 10 }: { count?: number }) {
  return (
    <span className={styles.confetti} aria-hidden="true">
      {Array.from({ length: count }, (_, index) => (
        <i key={index} style={{ "--i": index } as CSSProperties} />
      ))}
    </span>
  );
}
