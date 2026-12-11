import type { ThemeId } from "../../content";

/** Every world except the plain book has a drawn creature and a backdrop. */
export type CritterWorld = Exclude<ThemeId, "classic">;

/**
 * Round-tile mascot for each world, drawn in the picture-book style described
 * in `docs/style-guide.md`. The ids are the shipped theme ids, so a world that
 * reaches this map has already been folded by `normalizeTheme`.
 *
 * `forest` keeps the squirrel: the world used to be the wizard owl, and that
 * art belongs to no shipped theme any more.
 */
export const WORLD_MASCOT: Record<CritterWorld, string> = {
  forest: "/art/worlds/mascot-squirrel.jpg",
  pirate: "/art/worlds/mascot-crow.jpg",
  cyber: "/art/worlds/mascot-cat.jpg",
  kitty: "/art/worlds/mascot-kitty.jpg",
  ghost: "/art/worlds/mascot-ghost.jpg",
};

/**
 * Photographed worlds still use a raster backdrop; the kitty world is drawn as
 * an inline room (`KittyRoom`) so the pink library stays light, crisp on every
 * screen and inspectable from the tests.
 */
export const WORLD_BACKDROP: Record<Exclude<CritterWorld, "kitty">, string> = {
  forest: "/art/ambient-forest.webp",
  pirate: "/art/worlds/pirate-sea.jpg",
  cyber: "/art/worlds/space-nebula.jpg",
  ghost: "/art/worlds/ghost-sea.jpg",
};
