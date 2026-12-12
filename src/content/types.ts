export type ThemeId =
  | "classic"
  | "forest"
  | "cyber"
  | "pirate"
  | "kitty"
  | "ghost";

export interface Question {
  id: string;
  prompt: string;
  options: string[];
  answer: number;
  explanation: string;
}

export interface StoryPage {
  id: string;
  text: string;
  image: string;
  alt: string;
}

export interface StoryVideo {
  url: string;
  title: string;
  credit?: string;
  poster?: string;
  demo?: boolean;
  source?: "library" | "parent";
}

export interface StorySeries {
  id: string;
  name: string;
  part: number;
  total: number;
}

export interface Story {
  id: string;
  slug: string;
  title: string;
  subtitle: string;
  description: string;
  author?: string;
  cover: string;
  age: [number, number];
  minutes: number;
  category: string;
  reward: string;
  /** Server-side flag; older bundled entries only carry the category. */
  premium?: boolean;
  price?: number;
  series?: StorySeries;
  pages: StoryPage[];
  /** Set by the API when the reader may not open the whole book. */
  locked?: boolean;
  /** Real page count for a locked preview (its `pages` holds only page one). */
  pageCount?: number;
  video?: StoryVideo;
  quiz: Question[];
  status: "published" | "draft";
}

export interface Theme {
  id: ThemeId;
  name: string;
  short: string;
  description: string;
  premium?: boolean;
}

export interface ReadingRecord {
  page: number;
  startedAt: string;
  completedAt?: string;
}

export interface QuizRecord {
  score: number;
  total: number;
  attemptedAt: string;
  attempts: number;
}

export interface ProfileProgress {
  version: 1;
  reading: Record<string, ReadingRecord>;
  quizzes: Record<string, QuizRecord>;
  theme: ThemeId;
}
