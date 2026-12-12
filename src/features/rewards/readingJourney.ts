import type { ProfileProgress, Story } from "../../content/types";

export const READING_LEVELS = [
  { count: 5, title: "Yosh kitobxon" },
  { count: 15, title: "Ziyrak kitobxon" },
  { count: 30, title: "Bilim izlovchi" },
  { count: 50, title: "Hikoyalar ustasi" },
] as const;

/** A saved completion earns one place, even after another read or quiz. */
export function shelfBooks(
  catalog: readonly Story[],
  reading: ProfileProgress["reading"],
): Story[] {
  const unique = [
    ...new Map(catalog.map((story) => [story.id, story])).values(),
  ];
  return unique
    .filter((story) => !!reading[story.id]?.completedAt)
    .sort((a, b) => {
      const first = Date.parse(reading[a.id].completedAt!) || 0;
      const second = Date.parse(reading[b.id].completedAt!) || 0;
      return first - second;
    });
}

export function readingJourney(count: number, catalogCount: number) {
  const current = [...READING_LEVELS]
    .reverse()
    .find((level) => count >= level.count);
  const next = READING_LEVELS.find((level) => count < level.count);
  return {
    current,
    next,
    // A small catalogue must not set a target the child cannot yet reach.
    nextAvailable: next && next.count <= catalogCount ? next : undefined,
    title:
      current?.title ?? (count ? "Birinchi kitobim" : "Sayohat boshlanmoqda"),
  };
}

/** Start with five places; add rows as books arrive, then widen each level. */
export function shelfLayout(count: number) {
  const capacity =
    READING_LEVELS.find((level) => count <= level.count)?.count ??
    Math.ceil(count / 25) * 25;
  const width =
    capacity <= 5 ? 480 : capacity <= 15 ? 620 : capacity <= 30 ? 760 : 880;
  return { capacity, width, rows: Math.max(1, Math.ceil(count / 5)) };
}
