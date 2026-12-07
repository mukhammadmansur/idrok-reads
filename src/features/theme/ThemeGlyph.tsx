import { Anchor, Cat, Ghost, Orbit, Sparkles, Sun, TreePine } from "lucide-react";
import type { ThemeId } from "../../content";

const glyphs = {
  classic: Sun,
  forest: TreePine,
  cyber: Orbit,
  pirate: Anchor,
  kitty: Cat,
  ghost: Ghost,
} as const;

export function ThemeGlyph({
  theme,
  size = 20,
}: {
  theme: ThemeId;
  size?: number;
}) {
  const Glyph = glyphs[theme] ?? Sparkles;
  return <Glyph size={size} strokeWidth={1.8} aria-hidden="true" />;
}
