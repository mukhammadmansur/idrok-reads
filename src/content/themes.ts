import type { Theme, ThemeId } from "./types";

export const themeIds = [
  "classic",
  "forest",
  "cyber",
  "pirate",
  "kitty",
  "ghost",
] as const;

const legacyThemes: Record<string, ThemeId> = {
  magic: "forest",
  ice: "pirate",
  holo: "cyber",
};

export function normalizeTheme(value: unknown): ThemeId | null {
  if (typeof value !== "string") return null;
  if ((themeIds as readonly string[]).includes(value)) return value as ThemeId;
  return legacyThemes[value] ?? null;
}

/**
 * Entitlement lists come from the API with server world ids, so a purchased
 * forest arrives as `magic` and would never match the `forest` card the picker
 * renders. Folding the list through `normalizeTheme` keeps locks and ownership
 * on the same ids the rest of the app uses.
 */
export function normalizeThemeIds(values: readonly unknown[]): ThemeId[] {
  const ids = new Set<ThemeId>();
  for (const value of values ?? []) {
    const id = normalizeTheme(value);
    if (id) ids.add(id);
  }
  return [...ids];
}

export const isDarkTheme = (theme: ThemeId) =>
  theme === "cyber" || theme === "ghost";

export const themes: Theme[] = [
  {
    id: "classic",
    name: "Oddiy kitob",
    short: "Oddiy",
    description: "Iliq qog‘oz, sokin ranglar va tabiiy yorug‘lik.",
  },
  {
    id: "forest",
    name: "O‘rmon olami",
    short: "O‘rmon",
    description: "Yashil daraxtlar, iliq quyosh nurlari va sokin o‘rmon.",
  },
  {
    id: "cyber",
    name: "Kosmos olami",
    short: "Kosmos",
    description: "Chuqur ko‘k osmon, yulduzlar va kichik sayohatchilar.",
  },
  {
    id: "pirate",
    name: "Qaroqchilar dengizi",
    short: "Dengiz",
    description: "Shamol, kema va uzoq sohillar. Kashfiyot senga yaqin.",
  },
  {
    id: "kitty",
    name: "Pushti mushukcha",
    short: "Mushukcha",
    description: "Pushti kutubxona, iliq choy va mo‘jaz mushukcha.",
    premium: true,
  },
  {
    id: "ghost",
    name: "Arvoh qaroqchilar",
    short: "Arvoh",
    description: "Tumanli sohillar, eski chiroqlar va yaxshi arvoh-do‘st.",
    premium: true,
  },
];

export const themeById = (id: string) =>
  themes.find((theme) => theme.id === id) ?? themes[0];
