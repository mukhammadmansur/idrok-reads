import { normalizeTheme } from "../content/themes";
import type { ProfileProgress } from "../content/types";
export const STORAGE_KEY = "iqro.progress.v1";
export const emptyProgress = (): ProfileProgress => ({
  version: 1,
  reading: {},
  quizzes: {},
  theme: "classic",
});
const object = (v: unknown): v is Record<string, unknown> =>
  typeof v === "object" && v !== null && !Array.isArray(v);
/**
 * The API keeps its own world ids (`magic` for the forest world, `ice` for the
 * sea), so a progress payload that arrives from the server — or from a profile
 * saved by an older build — carries a theme the theme picker does not know.
 * Handing that straight to `data-theme` silently lands on the classic styles,
 * which is how a saved forest looked like a reset choice after a reload.
 * Every boundary that reads progress folds the id onto the shipped one first.
 */
export function normalizeProgress(progress: unknown): ProfileProgress {
  if (!object(progress)) return emptyProgress();
  const theme = normalizeTheme(progress.theme) ?? "classic";
  if (
    theme === progress.theme &&
    progress.version === 1 &&
    object(progress.reading) &&
    object(progress.quizzes)
  )
    return progress as unknown as ProfileProgress;
  return {
    version: 1,
    theme,
    reading: object(progress.reading)
      ? (progress.reading as ProfileProgress["reading"])
      : {},
    quizzes: object(progress.quizzes)
      ? (progress.quizzes as ProfileProgress["quizzes"])
      : {},
  };
}
export function readProgress(raw: string | null): ProfileProgress {
  try {
    const data: unknown = JSON.parse(raw || "null");
    if (!object(data) || data.version !== 1) return emptyProgress();
    const result = emptyProgress();
    const theme = normalizeTheme(data.theme);
    if (theme) result.theme = theme;
    if (object(data.reading))
      for (const [id, r] of Object.entries(data.reading)) {
        if (
          object(r) &&
          Number.isInteger(r.page) &&
          Number(r.page) >= 0 &&
          typeof r.startedAt === "string"
        )
          result.reading[id] = {
            page: Number(r.page),
            startedAt: r.startedAt,
            ...(typeof r.completedAt === "string"
              ? { completedAt: r.completedAt }
              : {}),
          };
      }
    if (object(data.quizzes))
      for (const [id, q] of Object.entries(data.quizzes)) {
        if (
          object(q) &&
          Number.isInteger(q.score) &&
          Number.isInteger(q.total) &&
          Number(q.total) > 0 &&
          Number(q.score) >= 0 &&
          Number(q.score) <= Number(q.total) &&
          typeof q.attemptedAt === "string" &&
          Number.isInteger(q.attempts) &&
          Number(q.attempts) > 0
        )
          result.quizzes[id] = {
            score: Number(q.score),
            total: Number(q.total),
            attemptedAt: q.attemptedAt,
            attempts: Number(q.attempts),
          };
      }
    return result;
  } catch {
    return emptyProgress();
  }
}
export function recordPage(
  state: ProfileProgress,
  id: string,
  page: number,
): ProfileProgress {
  return {
    ...state,
    reading: {
      ...state.reading,
      [id]: {
        ...state.reading[id],
        startedAt: state.reading[id]?.startedAt || new Date().toISOString(),
        page,
      },
    },
  };
}
export function completeStory(
  state: ProfileProgress,
  id: string,
  lastPage: number,
): ProfileProgress {
  const next = recordPage(state, id, lastPage);
  return {
    ...next,
    reading: {
      ...next.reading,
      [id]: {
        ...next.reading[id],
        completedAt: next.reading[id].completedAt || new Date().toISOString(),
      },
    },
  };
}
export function recordQuiz(
  state: ProfileProgress,
  id: string,
  score: number,
  total: number,
): ProfileProgress {
  const previous = state.quizzes[id];
  return {
    ...state,
    quizzes: {
      ...state.quizzes,
      [id]: {
        score: Math.max(previous?.score || 0, score),
        total,
        attemptedAt: new Date().toISOString(),
        attempts: (previous?.attempts || 0) + 1,
      },
    },
  };
}
