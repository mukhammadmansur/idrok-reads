import { useState } from "react";
import { imageSrcSet } from "../content/images";
import styles from "./ShimmerImage.module.css";

/**
 * An `<img>` wrapped in a warm animated shimmer frame that keeps the exact
 * image box (fixed aspect ratio) reserved before the bytes arrive, so covers
 * and illustrations never pop in or shift the layout.
 */
export function ShimmerImage({
  src,
  alt,
  imgClassName,
  frameClassName,
  eager = false,
  draggable = false,
  loadedOpacity,
  sizes,
  onLoad,
}: {
  src: string;
  alt: string;
  imgClassName?: string;
  frameClassName?: string;
  eager?: boolean;
  draggable?: boolean;
  /** Opacity to settle at once loaded (defaults to 1). */
  loadedOpacity?: number;
  /** CSS width hint for the 480/1100 srcset; omit for fixed-size covers. */
  sizes?: string;
  /** Reports the natural size once the bytes arrive. */
  onLoad?: (size: { naturalWidth: number; naturalHeight: number }) => void;
}) {
  const [loaded, setLoaded] = useState(false);
  const [fallback, setFallback] = useState(false);
  return (
    <span className={`${styles.frame} ${frameClassName ?? ""}`}>
      <img
        src={fallback ? src.replace(/\.webp$/, ".jpg") : src}
        srcSet={fallback ? undefined : imageSrcSet(src)}
        sizes={fallback ? undefined : sizes}
        alt={alt}
        draggable={draggable}
        decoding="async"
        loading={eager ? "eager" : "lazy"}
        fetchPriority={eager ? "high" : "auto"}
        className={`${imgClassName ?? ""} ${styles.image} ${
          loaded ? styles.loaded : ""
        }`}
        style={loaded ? { opacity: loadedOpacity ?? 1 } : undefined}
        onLoad={(event) => {
          setLoaded(true);
          onLoad?.({
            naturalWidth: event.currentTarget.naturalWidth,
            naturalHeight: event.currentTarget.naturalHeight,
          });
        }}
        onError={() => {
          if (!fallback && src.endsWith(".webp")) setFallback(true);
          else setLoaded(true);
        }}
      />
    </span>
  );
}
