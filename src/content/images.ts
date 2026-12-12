/**
 * Responsive images without a build step: every illustration under /art and
 * /worlds ships next to a 480px `-sm` sibling (see scripts/compress-images.py),
 * so a card cover does not have to download the full 1100px artwork. Remote
 * URLs (YouTube posters) are passed through untouched.
 */
const LOCAL = /^\/(?:art|worlds)\/.+\.(?:webp|jpe?g)$/i;

/** Keep speculative reader requests aligned with the illustration's srcset. */
export const READER_IMAGE_SIZES = "(max-width: 800px) 92vw, 720px";

export function hasSmallVariant(src: string): boolean {
  return LOCAL.test(src);
}

export function smallImage(src: string): string {
  if (!hasSmallVariant(src)) return src;
  return src.replace(/\.(webp|jpe?g)$/i, "-sm.$1");
}

export function imageSrcSet(src: string): string | undefined {
  if (!hasSmallVariant(src)) return undefined;
  return `${smallImage(src)} 480w, ${src} 1100w`;
}
