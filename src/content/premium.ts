import type { Story, ThemeId } from "./types";
import { normalizeTheme } from "./themes";

export const isPremiumStory = (
  story: Pick<Story, "category"> & { premium?: boolean },
) => story.premium ?? story.category.trim().toLowerCase() === "premium";

export const PREMIUM_PLAN_SLUGS = ["premium-oila", "vip"];

export const isPremiumPlan = (plan?: string | null) =>
  !!plan && PREMIUM_PLAN_SLUGS.includes(plan);

export const isVipPlan = (plan?: string | null) => plan === "vip";

export const STORY_SHOP_PRICE = 19000;
export const THEME_SHOP_PRICE = 9000;

/**
 * Which worlds cost money is editable in the staff panel, so the shop cards and
 * locks read `/api/pricing` through this map. `null` means the API never
 * answered, and the shipped `premium` flags keep the old behaviour.
 */
let worldPrices: Record<string, number> | null = null;

export function applyWorldPrices(rows: { id: string; price: number }[]) {
  // The API names worlds by their server id ("magic"), the app uses the shipped
  // id ("forest"); normalizeTheme folds both onto what the theme picker knows.
  const prices: Record<string, number> = {};
  for (const row of rows) {
    const id = normalizeTheme(row.id);
    if (id) prices[id] = Number(row.price) || 0;
  }
  worldPrices = prices;
}

export const isPremiumTheme = (id: ThemeId) =>
  worldPrices ? (worldPrices[id] ?? 0) > 0 : id === "kitty" || id === "ghost";

/** What one world costs on its own; 0 means it is not sold separately. */
export const themeShopPrice = (id: ThemeId) =>
  worldPrices?.[id] ?? (isPremiumTheme(id) ? THEME_SHOP_PRICE : 0);

export interface ItemAccess {
  premium: boolean;
  vip: boolean;
  ownedStories: string[];
  ownedThemes: string[];
}

export function isStoryLocked(
  story: Pick<Story, "id" | "category" | "price"> & { premium?: boolean },
  access: Pick<ItemAccess, "premium" | "vip" | "ownedStories">,
) {
  const premiumStory = isPremiumStory(story);
  const priced = (story.price ?? 0) > 0;
  if (!premiumStory && !priced) return false;
  if (access.vip || access.ownedStories.includes(story.id)) return false;
  return !(premiumStory && access.premium);
}

export function isThemeLocked(
  id: ThemeId,
  access: Pick<ItemAccess, "premium" | "ownedThemes">,
) {
  if (!isPremiumTheme(id)) return false;
  return !access.premium && !access.ownedThemes.includes(id);
}

export function maxChildrenForPlan(
  subscription?: { maxChildren?: number | null } | null,
): number {
  if (!subscription) return 1;
  if (
    subscription.maxChildren === null ||
    subscription.maxChildren === undefined
  ) {
    return 6;
  }
  return Math.max(1, Math.min(6, subscription.maxChildren));
}
