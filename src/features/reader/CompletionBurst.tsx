import { useState, type CSSProperties } from "react";
import styles from "./CompletionBurst.module.css";

/** One finite, varied burst per finish; decorations never intercept input. */
export function CompletionBurst() {
  const [pieces] = useState(() => {
    const palettes = [
      ["#e9b949", "#dd6b45", "#62ad89", "#7da9d9"],
      ["#f3cb65", "#d883af", "#a898d6", "#71bdb5"],
      ["#f0ac55", "#6aa7d2", "#73ac70", "#df7b65"],
    ];
    const colors = palettes[Math.floor(Math.random() * palettes.length)];
    return Array.from({ length: 64 }, (_, i) => {
      const angle = Math.PI * (1.08 + Math.random() * 0.84);
      const distance = 180 + Math.random() * 380;
      return {
        "--dx": `${Math.cos(angle) * distance}px`,
        "--dy": `${Math.sin(angle) * distance}px`,
        "--spin": `${(Math.random() - 0.5) * 900}deg`,
        "--delay": `${Math.random() * 0.65}s`,
        "--duration": `${2.5 + Math.random() * 1.1}s`,
        "--color": colors[i % colors.length],
        "--start": `${i % 2 ? 28 : 72}%`,
      } as CSSProperties;
    });
  });
  return (
    <div className={styles.burst} data-completion-burst aria-hidden="true">
      {pieces.map((style, i) => (
        <i key={i} style={style} />
      ))}
    </div>
  );
}
