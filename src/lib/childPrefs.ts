import {
  getLocalProfiles,
  saveLocalProfiles,
  type LocalChildProfile,
} from "./localProfiles";

export type AgeGroup = "5-6" | "7-8" | "9-11";

const AGE_KEY = "iqro.child_ages.v1";

function readMap(): Record<string, AgeGroup> {
  try {
    const raw = localStorage.getItem(AGE_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === "object" ? parsed : {};
  } catch {
    return {};
  }
}

/**
 * Age group chosen for a child, used for book recommendations.
 * Falls back to the age captured on a guest profile (onboarding).
 */
export function getChildAge(
  id: string | null | undefined,
): AgeGroup | undefined {
  if (!id) return undefined;
  const map = readMap();
  if (map[id]) return map[id];
  try {
    return getLocalProfiles().find((profile) => profile.id === id)?.ageGroup;
  } catch {
    return undefined;
  }
}

/** Saves (or clears) the age preference and keeps guest profiles in sync. */
export function setChildAge(id: string, age: AgeGroup | null): void {
  try {
    const map = readMap();
    if (age) map[id] = age;
    else delete map[id];
    localStorage.setItem(AGE_KEY, JSON.stringify(map));
  } catch {
    // Storage is optional.
  }
  try {
    const profiles = getLocalProfiles();
    const index = profiles.findIndex((profile) => profile.id === id);
    if (index !== -1) {
      const next: LocalChildProfile = {
        ...profiles[index],
        ageGroup: age ?? undefined,
      };
      profiles[index] = next;
      saveLocalProfiles(profiles);
    }
  } catch {
    // Guest profiles are optional; the preference still persists above.
  }
}
