import { describe, expect, it } from "vitest";
import { themes } from "../../content/themes";
import type { ThemeId } from "../../content/types";
import { WORLD_BACKDROP, WORLD_MASCOT } from "./worldArt";

const publicArt = new Set(
  Object.keys(import.meta.glob("../../../public/art/**/*")).map((path) =>
    path.replace("../../../public", ""),
  ),
);

const worlds = themes
  .map((theme) => theme.id)
  .filter((id): id is Exclude<ThemeId, "classic"> => id !== "classic");

describe("world art registry", () => {
  it("gives every world card its own mascot that exists on disk", () => {
    expect(Object.keys(WORLD_MASCOT).sort()).toEqual([...worlds].sort());
    for (const world of worlds) {
      const path = WORLD_MASCOT[world];
      expect(path, world).toBeTruthy();
      expect(publicArt.has(path), path).toBe(true);
    }
    expect(new Set(Object.values(WORLD_MASCOT)).size).toBe(worlds.length);
  });
  it("keeps the retired wizard art out of the forest world", () => {
    // "O‘rmon olami" reused to show the wizard owl; no shipped world may.
    expect(WORLD_MASCOT.forest).toBe("/art/worlds/mascot-squirrel.jpg");
    for (const path of Object.values(WORLD_MASCOT))
      expect(path).not.toMatch(/owl|magic|wizard/);
    expect(publicArt.has("/art/worlds/mascot-owl.jpg")).toBe(false);
    expect(publicArt.has("/art/worlds/magic-room.jpg")).toBe(false);
    expect(publicArt.has("/art/ambient-magic.webp")).toBe(false);
  });
  it("draws the mushukcha room instead of a backdrop", () => {
    expect(Object.keys(WORLD_BACKDROP).sort()).toEqual(
      worlds.filter((world) => world !== "kitty").sort(),
    );
    for (const path of Object.values(WORLD_BACKDROP))
      expect(publicArt.has(path), path).toBe(true);
  });
});
