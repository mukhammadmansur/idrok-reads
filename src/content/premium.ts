import type { Story, ThemeId } from "./types";

export const isPremiumStory = (story: Pick<Story, "category">) =>
  story.category.trim().toLowerCase() === "premium";

export const isPremiumTheme = (id: ThemeId) => id === "kitty" || id === "ghost";

export const PREMIUM_PLAN_SLUGS = ["premium-oila", "vip"];

export const isPremiumPlan = (plan?: string | null) =>
  !!plan && PREMIUM_PLAN_SLUGS.includes(plan);

export const isVipPlan = (plan?: string | null) => plan === "vip";

export const STORY_SHOP_PRICE = 19000;
export const THEME_SHOP_PRICE = 9000;

export interface ItemAccess {
  premium: boolean;
  vip: boolean;
  ownedStories: string[];
  ownedThemes: string[];
}

export function isStoryLocked(
  story: Pick<Story, "id" | "category" | "price">,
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
  if (subscription.maxChildren === null || subscription.maxChildren === undefined) {
    return 6;
  }
  return Math.max(1, Math.min(6, subscription.maxChildren));
}
