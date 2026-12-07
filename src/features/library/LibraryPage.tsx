import { useEffect, useState, type CSSProperties } from "react";
import {
  Atom,
  Award,
  BookOpen,
  Check,
  Gem,
  Landmark,
  Play,
  Search,
  Sparkles,
  Trophy,
  Wand2,
  X,
  type LucideIcon,
} from "lucide-react";
import { Link, useSearchParams } from "react-router-dom";
import { personalize, stories } from "../../content";
import type { Story } from "../../content/types";
import { isStoryLocked } from "../../content/premium";
import { useProgress } from "../../lib/context";
import { PremiumLockModal } from "../premium/PremiumLockModal";
import { ShimmerImage } from "../../design-system/ShimmerImage";
import { AhaMomentBanner } from "../onboarding/AhaMomentBanner";
import { WorldCritter } from "../theme/WorldCritter";
import { rememberBackOrigin } from "../../lib/backNav";
import styles from "./LibraryPage.module.css";

type CategoryTheme = "all" | "fairy" | "science" | "history" | "premium";

interface WorldTopic {
  id: string;
  category: string;
  label: string;
  sublabel: string;
  theme: CategoryTheme;
  icon: LucideIcon;
}

const WORLD_TOPICS: WorldTopic[] = [
  {
    id: "all",
    category: "all",
    label: "Barchasi",
    sublabel: "Barcha kitoblar",
    theme: "all",
    icon: BookOpen,
  },
  {
    id: "Ertak",
    category: "Ertak",
    label: "Ertaklar",
    sublabel: "Sehrli ertaklar",
    theme: "fairy",
    icon: Wand2,
  },
  {
    id: "Ilmiy",
    category: "Ilmiy",
    label: "Ilmiy",
    sublabel: "Fan va tabiat sirlari",
    theme: "science",
    icon: Atom,
  },
  {
    id: "Tarixiy",
    category: "Tarixiy",
    label: "Tarixiy",
    sublabel: "Ajdodlar izidan",
    theme: "history",
    icon: Landmark,
  },
  {
    id: "Premium",
    category: "Premium",
    label: "Premium",
    sublabel: "Maxsus kitoblar",
    theme: "premium",
    icon: Gem,
  },
];

const CATEGORY_META: Record<string, { theme: CategoryTheme; icon: LucideIcon }> = {
  ertak: { theme: "fairy", icon: Wand2 },
  ilmiy: { theme: "science", icon: Atom },
  tarixiy: { theme: "history", icon: Landmark },
  premium: { theme: "premium", icon: Gem },
};

const STATUS_OPTIONS: { id: string; label: string; icon: LucideIcon }[] = [
  { id: "all", label: "Barcha kitoblar", icon: Sparkles },
  { id: "reading", label: "O‘qilayotganlar", icon: BookOpen },
  { id: "completed", label: "Tugatilganlar", icon: Trophy },
];

export function LibraryPage() {
  const {
    progress,
    children: profiles,
    selectedChildId,
    user,
    premium,
    vip,
    ownedStories,
  } = useProgress();
  const [lockOpen, setLockOpen] = useState(false);
  const [openBook, setOpenBook] = useState<string | null>(null);
  const child = profiles.find((profile) => profile.id === selectedChildId);
  const world = progress.theme === "classic" ? null : progress.theme;
  const [params, setParams] = useSearchParams();

  useEffect(() => {
    rememberBackOrigin("library");
  }, []);

  const query = params.get("q") ?? "";
  const topic = params.get("topic") ?? "all";
  const status = ["reading", "completed"].includes(params.get("status") ?? "")
    ? params.get("status")!
    : "all";

  const changeFilter = (key: string, value: string) => {
    const next = new URLSearchParams(params);
    if (value && value !== "all") next.set(key, value);
    else next.delete(key);
    setParams(next, { replace: true });
  };

  // Telefonda hover yo‘q: birinchi teginish kitobni ochadi, ikkinchisi olib boradi.
  const openOnTouch =
    (id: string) => (event: { preventDefault(): void }) => {
      if (openBook !== id && window.matchMedia("(hover: none)").matches) {
        event.preventDefault();
        setOpenBook(id);
      }
    };

  const normalize = (value: string) =>
    value
      .toLocaleLowerCase("uz")
      .normalize("NFKC")
      .replace(/[‘’ʻʼ`']/g, "")
      .trim();

  const filtered = stories.filter((story) => {
    const record = progress.reading[story.id];
    const matchesStatus =
      status === "all" ||
      (status === "completed"
        ? !!record?.completedAt
        : !!record && !record.completedAt);
    const matchesTopic =
      topic === "all" || normalize(story.category) === normalize(topic);
    return (
      matchesStatus &&
      matchesTopic &&
      normalize(`${story.title} ${story.subtitle} ${story.category}`).includes(
        normalize(query.trim()),
      )
    );
  });

  // Multi-part series collapse into one playlist-style card at the position
  // of their first visible part.
  type LibraryEntry =
    | { kind: "story"; story: Story }
    | { kind: "series"; seriesId: string; name: string; parts: Story[] };
  const entries: LibraryEntry[] = [];
  const seenSeries = new Set<string>();
  for (const story of filtered) {
    if (story.series && story.series.total > 1) {
      if (seenSeries.has(story.series.id)) continue;
      seenSeries.add(story.series.id);
      const parts = filtered
        .filter((s) => s.series?.id === story.series?.id)
        .sort((a, b) => (a.series?.part ?? 0) - (b.series?.part ?? 0));
      entries.push({
        kind: "series",
        seriesId: story.series.id,
        name: story.series.name,
        parts,
      });
    } else {
      entries.push({ kind: "story", story });
    }
  }

  const completed = stories.filter(
    (story) => progress.reading[story.id]?.completedAt,
  ).length;

  return (
    <div className={styles.page}>
      {/* 1. TOP BAR: Compact, joyful, child-centric */}
      <header className={styles.libraryHeader}>
        <div className={styles.headerLeft}>
          <div className={styles.headerCopy}>
            <h1 className={styles.pageTitle}>
              <span className={styles.titleIcon}>
                <BookOpen size={28} />
              </span>
              <span>{world ? "Sehrli kitoblar javoni" : "Kitoblar javoni"}</span>
            </h1>
            <p className={styles.pageSubtitle}>
              {world
                ? "Yangi olamga qadam qo‘y — birgalikda o‘qiymiz!"
                : "O‘zingga yoqqan kitobni tanla, yangi hikoya seni kutmoqda."}
            </p>
          </div>
          {world && (
            <WorldCritter
              world={world}
              variant="inline"
              className={styles.headerBuddy}
            />
          )}
        </div>

        <div className={styles.headerRight}>
          <div className={styles.searchBox}>
            <Search size={18} aria-hidden="true" className={styles.searchIcon} />
            <label htmlFor="story-search" className="sr-only">
              Ertak qidirish
            </label>
            <input
              id="story-search"
              type="search"
              value={query}
              onChange={(event) => changeFilter("q", event.target.value)}
              placeholder="Kitob yoki hikoya nomini yoz..."
              autoComplete="off"
            />
            {query && (
              <button
                type="button"
                className={styles.clearSearchBtn}
                onClick={() => changeFilter("q", "")}
                aria-label="Qidiruvni tozalash"
              >
                <X size={15} />
              </button>
            )}
          </div>

          <span className={styles.storyCounter}>
            <Sparkles size={15} style={{ color: "var(--gold)" }} />
            {stories.length} ta ertak
          </span>
        </div>
      </header>

      {/* Soft Aha-Moment Banner if applicable */}
      {!user && completed > 0 && (
        <AhaMomentBanner childName={child?.name ?? "Kitobxon"} />
      )}

      {/* 2. CONTROLS BAR: Playful Themed Worlds + Reading Status */}
      <section className={styles.filterBar} aria-label="Ertaklar filtri">
        {/* World / Topic Tiles */}
        <div className={styles.worldList} role="group" aria-label="Sehrli olamlar">
          {WORLD_TOPICS.map((item) => {
            const isActive =
              normalize(topic) === normalize(item.category) ||
              (item.id === "all" && topic === "all");
            const Icon = item.icon;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => changeFilter("topic", item.id)}
                className={`${styles.worldTile} ${styles[`theme_${item.theme}`]} ${
                  isActive ? styles.worldTileActive : ""
                }`}
                aria-pressed={isActive}
              >
                <div className={styles.worldIconWrap}>
                  <Icon size={24} strokeWidth={1.8} aria-hidden="true" />
                </div>
                <div className={styles.worldText}>
                  <strong className={styles.worldLabel}>{item.label}</strong>
                  <span className={styles.worldSublabel}>{item.sublabel}</span>
                </div>
              </button>
            );
          })}
        </div>

        {/* Status Pills */}
        <div className={styles.statusGroup} role="group" aria-label="O‘qish holati">
          {STATUS_OPTIONS.map((item) => {
            const Icon = item.icon;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => changeFilter("status", item.id)}
                className={`${styles.statusPill} ${
                  status === item.id ? styles.statusPillActive : ""
                }`}
                aria-pressed={status === item.id}
              >
                <Icon size={16} />
                <span>{item.label}</span>
              </button>
            );
          })}
        </div>
      </section>

      {/* 3. STORY CARDS GRID / EMPTY STATE */}
      <section className={styles.bookshelfSection} aria-label="Kitoblar javoni">
        {filtered.length === 0 ? (
          <div className={styles.emptyState}>
            <div className={styles.emptyIcon}>
              <Search size={42} />
            </div>
            <h3>Ertak topilmadi</h3>
            <p>
              {query
                ? `«${query}» bo‘yicha hech qanday ertak chiqmadi. Boshqa so‘z bilan qidirib ko‘r!`
                : "Bu bo‘limda hozircha kitob yo‘q. Barcha ertaklarni ochishing mumkin."}
            </p>
            <button
              type="button"
              className={styles.resetFiltersBtn}
              onClick={() => {
                const next = new URLSearchParams(params);
                next.delete("q");
                next.delete("status");
                next.delete("topic");
                setParams(next, { replace: true });
              }}
            >
              <BookOpen size={20} />
              <span>Barcha ertaklarni ko‘rish</span>
            </button>
          </div>
        ) : (
          <div
            className={styles.booksGrid}
            key={`${topic}|${status}|${query}`}
          >
            {entries.map((entry, index) => {
              if (entry.kind === "series") {
                const parts = entry.parts;
                const doneCount = parts.filter(
                  (part) => progress.reading[part.id]?.completedAt,
                ).length;
                const nextPart =
                  parts.find((part) => !progress.reading[part.id]?.completedAt) ??
                  parts[0];
                const allDone = doneCount === parts.length;
                const locked = isStoryLocked(nextPart, {
                  premium,
                  vip,
                  ownedStories,
                });
                const seriesCatMeta =
                  CATEGORY_META[normalize(nextPart.category)] ?? {
                    theme: "all" as CategoryTheme,
                    icon: BookOpen,
                  };
                const SeriesIcon = seriesCatMeta.icon;
                return (
                  <div
                    key={`series-${entry.seriesId}`}
                    style={{ "--i": index } as CSSProperties}
                    className={`${styles.bookCard} ${
                      seriesCatMeta.theme === "premium" ? styles.card_premium : ""
                    } ${locked ? styles.bookLocked : ""} ${
                      allDone ? styles.cardCompleted : ""
                    } ${openBook === entry.seriesId ? styles.bookOpen : ""}`}
                  >
                    <div className={styles.stage}>
                      <span className={styles.shelfBoard} aria-hidden="true" />
                      <div className={styles.standing}>
                        <Link
                          to={`/story/${nextPart.slug}`}
                          className={styles.bookCover}
                          aria-label={`${entry.name} haqida batafsil`}
                          onClick={(event) => {
                            if (locked) {
                              event.preventDefault();
                              setLockOpen(true);
                              return;
                            }
                            openOnTouch(entry.seriesId)(event);
                          }}
                        >
                          <span className={styles.faceBack} aria-hidden="true" />
                          <span className={styles.faceSpine} aria-hidden="true" />
                          <span className={styles.faceTop} aria-hidden="true" />
                          <span className={styles.faceBottom} aria-hidden="true" />
                          <span className={styles.bookPages} aria-hidden="true" />
                          <span className={styles.coverFace}>
                            <ShimmerImage
                              src={nextPart.cover}
                              alt={`${entry.name} muqovasi`}
                              imgClassName={styles.coverImage}
                              frameClassName={styles.coverShimmer}
                            />
                            <span className={styles.coverTopBadges}>
                              {seriesCatMeta.theme === "premium" ? (
                                <span className={styles.premiumChip}>
                                  <Gem size={13} /> Premium
                                </span>
                              ) : (
                                <span className={styles.categoryBadge}>
                                  <SeriesIcon size={14} />
                                  <span>{nextPart.category}</span>
                                </span>
                              )}
                              {allDone ? (
                                <span className={styles.ribbonCompleted}>
                                  <Sparkles size={13} /> Seriya tugallandi
                                </span>
                              ) : doneCount > 0 ? (
                                <span className={styles.ribbonReading}>
                                  {doneCount}/{parts.length} qism o‘qildi
                                </span>
                              ) : (
                                <span className={styles.ribbonAge}>
                                  {nextPart.age[0]}–{nextPart.age[1]} yosh
                                </span>
                              )}
                            </span>
                            <span className={styles.coverPlate}>
                              <span className={styles.coverPlateTitle}>
                                {entry.name}
                              </span>
                              <span className={styles.coverPlateNote}>
                                {allDone
                                  ? "Barcha qismlar o‘qildi"
                                  : `Keyingi: ${nextPart.title}`}
                              </span>
                            </span>
                          </span>
                        </Link>
                      </div>
                      <div className={styles.spread}>
                        <button
                          type="button"
                          className={styles.spreadClose}
                          aria-label="Kitobni yopish"
                          onClick={() => setOpenBook(null)}
                        >
                          <X size={14} />
                        </button>
                        <Link
                          to={`/story/${nextPart.slug}`}
                          className={styles.pageLeft}
                          aria-label={`${entry.name} haqida batafsil`}
                        >
                          <h3 className={styles.pageTitle}>{entry.name}</h3>
                          <span className={styles.pageArt}>
                            <img src={nextPart.cover} alt="" loading="lazy" />
                          </span>
                          <p className={styles.pageText}>
                            {personalize(nextPart.description, child?.name)}
                          </p>
                          <span
                            className={styles.pageSquiggle}
                            aria-hidden="true"
                          />
                        </Link>
                        <span className={styles.gutter} aria-hidden="true" />
                        <div className={styles.pageRight}>
                          <span className={styles.partsKicker}>Qismlar</span>
                          <ul className={styles.leafParts}>
                            {parts.map((part, partIndex) => {
                              const partDone = !!progress.reading[part.id]
                                ?.completedAt;
                              return (
                                <li key={part.id}>
                                  <Link
                                    to={`/story/${part.slug}`}
                                    className={`${styles.leafPart} ${
                                      partDone ? styles.leafPartDone : ""
                                    }`}
                                    onClick={(event) => {
                                      if (locked) {
                                        event.preventDefault();
                                        setLockOpen(true);
                                      }
                                    }}
                                  >
                                    <span className={styles.leafPartNum}>
                                      {partDone ? (
                                        <Check size={12} />
                                      ) : (
                                        partIndex + 1
                                      )}
                                    </span>
                                    <span>{part.title}</span>
                                  </Link>
                                </li>
                              );
                            })}
                          </ul>
                        </div>
                      </div>
                    </div>
                  </div>
                );
              }

              const story = entry.story;
              const record = progress.reading[story.id];
              const isCompleted = !!record?.completedAt;
              const percent = isCompleted
                ? 100
                : record
                  ? Math.min(
                      99,
                      Math.round(((record.page + 1) / story.pages.length) * 100),
                    )
                  : 0;
              const locked = isStoryLocked(story, {
                premium,
                vip,
                ownedStories,
              });

              const normCat = normalize(story.category);
              const catMeta = CATEGORY_META[normCat] ?? {
                theme: "all" as CategoryTheme,
                icon: BookOpen,
              };
              const cardTheme = catMeta.theme;
              const CategoryIcon = catMeta.icon;

              return (
                <div
                  key={story.id}
                  style={{ "--i": index } as CSSProperties}
                  className={`${styles.bookCard} ${
                    cardTheme === "premium" ? styles.card_premium : ""
                  } ${
                    locked ? styles.bookLocked : ""
                  } ${isCompleted ? styles.cardCompleted : ""} ${
                    openBook === story.id ? styles.bookOpen : ""
                  }`}
                >
                  <div className={styles.stage}>
                    <span className={styles.shelfBoard} aria-hidden="true" />
                    <div className={styles.standing}>
                      <Link
                        to={`/story/${story.slug}`}
                        className={styles.bookCover}
                        aria-label={`${story.title} haqida batafsil`}
                        onClick={(event) => {
                          if (locked) {
                            event.preventDefault();
                            setLockOpen(true);
                            return;
                          }
                          openOnTouch(story.id)(event);
                        }}
                      >
                        <span className={styles.faceBack} aria-hidden="true" />
                          <span className={styles.faceSpine} aria-hidden="true" />
                          <span className={styles.faceTop} aria-hidden="true" />
                          <span className={styles.faceBottom} aria-hidden="true" />
                          <span className={styles.bookPages} aria-hidden="true" />
                        <span className={styles.coverFace}>
                          <ShimmerImage
                            src={story.cover}
                            alt={`${story.title} muqovasi`}
                            imgClassName={styles.coverImage}
                            frameClassName={styles.coverShimmer}
                          />
                          <span className={styles.coverTopBadges}>
                            {cardTheme === "premium" ? (
                              <span className={styles.premiumChip}>
                                <Gem size={13} /> Premium
                              </span>
                            ) : (
                              <span className={styles.categoryBadge}>
                                <CategoryIcon size={14} />
                                <span>{story.category}</span>
                              </span>
                            )}
                            {isCompleted ? (
                              <span className={styles.ribbonCompleted}>
                                <Sparkles size={13} /> O‘qib bo‘lindi
                              </span>
                            ) : percent > 0 ? (
                              <span className={styles.ribbonReading}>
                                {percent}% o‘qildi
                              </span>
                            ) : (
                              <span className={styles.ribbonAge}>
                                {story.age[0]}–{story.age[1]} yosh
                              </span>
                            )}
                          </span>
                          <span className={styles.coverPlate}>
                            <span className={styles.coverPlateTitle}>
                              {story.title}
                            </span>
                            <span className={styles.coverPlateNote}>
                              {story.subtitle}
                            </span>
                          </span>
                        </span>
                      </Link>
                    </div>
                    <div className={styles.spread}>
                      <button
                        type="button"
                        className={styles.spreadClose}
                        aria-label="Kitobni yopish"
                        onClick={() => setOpenBook(null)}
                      >
                        <X size={14} />
                      </button>
                      <Link
                        to={`/story/${story.slug}`}
                        className={styles.pageLeft}
                        aria-label={`${story.title} haqida batafsil`}
                      >
                        <h3 className={styles.pageTitle}>{story.title}</h3>
                        <span className={styles.pageArt}>
                          <img src={story.cover} alt="" loading="lazy" />
                        </span>
                        <p className={styles.pageText}>
                          {personalize(story.description, child?.name)}
                        </p>
                        <span className={styles.pageSquiggle} aria-hidden="true" />
                      </Link>
                      <span className={styles.gutter} aria-hidden="true" />
                      <div className={styles.pageRight}>
                        <span className={styles.medal}>
                          <Award size={20} />
                        </span>
                        <span className={styles.pageMeta}>
                          {story.pages.length} sahifa · {story.age[0]}–
                          {story.age[1]} yosh
                        </span>
                        <Link
                          to={`/read/${story.slug}`}
                          className={styles.pageCta}
                          aria-label={`${story.title} kitobini o‘qish`}
                          onClick={(event) => {
                            if (locked) {
                              event.preventDefault();
                              setLockOpen(true);
                            }
                          }}
                        >
                          <Play size={16} fill="currentColor" />
                          Kitobni o‘qish
                        </Link>
                        <span className={styles.pageReward}>
                          «{story.reward}» nishoni
                        </span>
                      </div>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </section>
      <PremiumLockModal
        open={lockOpen}
        onClose={() => setLockOpen(false)}
        kind="story"
      />
    </div>
  );
}
