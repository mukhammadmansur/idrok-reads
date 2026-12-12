import type { Question, Story } from "./types";

/**
 * The library is served by the API (`/api/content`) so a staff edit in the
 * panel reaches the site without a rebuild. Nothing is bundled: the seed JSON
 * lives in the Django app (`django/core/seed/library.json`) and only the server
 * reads it. The browser caches the last payload it was allowed to see, which
 * keeps already-opened books readable offline without shipping paid text to
 * every visitor.
 */
type AuthoredStory = Omit<Story, "pages" | "age" | "status"> & {
  age: number[];
  status: string;
  pages: Omit<Story["pages"][number], "id">[];
};

export interface AuthoredLibrary {
  stories: AuthoredStory[];
  generalQuiz: Question[];
}

function toStory(story: AuthoredStory): Story {
  return {
    ...story,
    age: [story.age[0], story.age[1]],
    status: "published",
    pages: story.pages.map((page, index) => ({
      id: `${story.id}-${index}`,
      ...page,
    })),
  };
}

/**
 * Both arrays are mutated in place, never replaced: every module that
 * imported `stories` keeps a valid reference after the API content lands.
 * `applyLibrary` runs before the first render (see main.tsx), so no component
 * ever re-renders with different text mid-read.
 */
export const stories: Story[] = [];
export const generalQuiz: Question[] = [];

export function applyLibrary(library: AuthoredLibrary): void {
  const previous = new Map(stories.map((story) => [story.id, story]));
  stories.length = 0;
  stories.push(
    ...library.stories
      .filter((story) => story.status === "published")
      .map(toStory)
      .map((story) => {
        // The API shortens a book this reader may not open to a preview: one
        // page and questions without answers. Keep the copy already in memory
        // (hydrated from the browser cache, or fetched while a plan was active)
        // so an entitled reader never loses text mid-session; the paywall still
        // reads entitlements.
        const old = previous.get(story.id);
        if (
          story.locked &&
          old &&
          old.pages.length > story.pages.length
        )
          return { ...story, pages: old.pages, quiz: old.quiz };
        return story;
      }),
  );
  generalQuiz.length = 0;
  generalQuiz.push(...library.generalQuiz);
}

export const storyBySlug = (slug: string | undefined) =>
  stories.find((story) => story.slug === slug);

export const storyById = (id: string | undefined) =>
  stories.find((story) => story.id === id);

export const personalize = (text: string, name?: string | null) => {
  const childName = name?.trim() || "Ali";
  return text.split("{ism}").join(childName);
};

export function nextStoryOf(story: Story): Story | undefined {
  if (story.series) {
    const next = stories.find(
      (entry) =>
        entry.series?.id === story.series!.id &&
        entry.series.part === story.series!.part + 1,
    );
    if (next) return next;
  }
  const fallback = stories[(stories.indexOf(story) + 1) % stories.length];
  return fallback?.id === story.id ? undefined : fallback;
}
