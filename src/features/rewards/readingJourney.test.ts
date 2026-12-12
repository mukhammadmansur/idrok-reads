import { describe, expect, it } from "vitest";
import { stories } from "../../content";
import { completeStory, emptyProgress, recordPage } from "../../lib/progress";
import { readingJourney, shelfBooks, shelfLayout } from "./readingJourney";

describe("personal bookshelf", () => {
  it("does not award an opened but unfinished story a shelf place", () => {
    const progress = recordPage(emptyProgress(), stories[0].id, 2);
    expect(shelfBooks(stories, progress.reading)).toEqual([]);
  });

  it("keeps a finished book and its original completion after rereading", () => {
    const story = stories[0];
    const finished = completeStory(
      emptyProgress(),
      story.id,
      story.pages.length - 1,
    );
    const originalDate = finished.reading[story.id].completedAt;
    const reread = completeStory(
      recordPage(finished, story.id, 0),
      story.id,
      story.pages.length - 1,
    );
    expect(shelfBooks(stories, reread.reading).map((book) => book.id)).toEqual([
      story.id,
    ]);
    expect(reread.reading[story.id].completedAt).toBe(originalDate);
    expect(shelfBooks([story, story], reread.reading)).toHaveLength(1);
  });

  it("places old completions first without rearranging the live catalogue", () => {
    const [first, second] = stories;
    const catalog = [second, first];
    const reading = {
      [first.id]: {
        page: 2,
        startedAt: "2026-12-01",
        completedAt: "2026-12-02",
      },
      [second.id]: {
        page: 2,
        startedAt: "2026-12-01",
        completedAt: "2026-12-03",
      },
    };
    expect(shelfBooks(catalog, reading).map((book) => book.id)).toEqual([
      first.id,
      second.id,
    ]);
    expect(catalog.map((book) => book.id)).toEqual([second.id, first.id]);
  });
});

describe("cumulative reading levels", () => {
  it("awards the five-book level at five, then asks for fifteen total", () => {
    expect(readingJourney(4, 50).current).toBeUndefined();
    expect(readingJourney(5, 50).current?.title).toBe("Yosh kitobxon");
    expect(readingJourney(5, 50).nextAvailable?.count).toBe(15);
    expect(readingJourney(15, 50).current?.title).toBe("Ziyrak kitobxon");
    expect(readingJourney(50, 50).next).toBeUndefined();
  });

  it("does not promote an impossible next target for an eleven-story catalogue", () => {
    expect(readingJourney(5, 11).next?.count).toBe(15);
    expect(readingJourney(5, 11).nextAvailable).toBeUndefined();
    expect(readingJourney(0, 0).nextAvailable).toBeUndefined();
    expect(readingJourney(1, 11).title).toBe("Birinchi kitobim");
  });
});

describe("growing home bookshelf", () => {
  it("starts compact for five books and grows only when another row is needed", () => {
    expect(shelfLayout(0)).toEqual({ capacity: 5, width: 480, rows: 1 });
    expect(shelfLayout(5)).toEqual({ capacity: 5, width: 480, rows: 1 });
    expect(shelfLayout(6)).toEqual({ capacity: 15, width: 620, rows: 2 });
    expect(shelfLayout(15).rows).toBe(3);
    expect(shelfLayout(16)).toEqual({ capacity: 30, width: 760, rows: 4 });
  });
});
