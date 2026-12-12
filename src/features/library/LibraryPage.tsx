import { useEffect, useId, useMemo, useState, type CSSProperties } from "react";
import {
  Atom,
  BookOpen,
  Check,
  Crown,
  Gem,
  Landmark,
  Languages,
  Lock,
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
import { imageSrcSet, smallImage } from "../../content/images";
import { isStoryLocked } from "../../content/premium";
import { useProgress } from "../../lib/context";
import { PremiumLockModal } from "../premium/PremiumLockModal";
import { ShimmerImage } from "../../design-system/ShimmerImage";
import { AhaMomentBanner } from "../onboarding/AhaMomentBanner";
import { WorldCritter } from "../theme/WorldCritter";
import { rememberBackOrigin } from "../../lib/backNav";
import { shuffle } from "../../lib/shuffle";
import styles from "./LibraryPage.module.css";

type CategoryTheme =
  | "all"
  | "fairy"
  | "science"
  | "history"
  | "premium"
  | "language";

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
    id: "Chet tillari",
    category: "Chet tillari",
    label: "Chet tillari",
    sublabel: "Inglizcha ertaklar",
    theme: "language",
    icon: Languages,
  },
];

const CATEGORY_META: Record<string, { theme: CategoryTheme; icon: LucideIcon }> = {
  ertak: { theme: "fairy", icon: Wand2 },
  ilmiy: { theme: "science", icon: Atom },
  tarixiy: { theme: "history", icon: Landmark },
  premium: { theme: "premium", icon: Gem },
  "chet tillari": { theme: "language", icon: Languages },
};

const STATUS_OPTIONS: { id: string; label: string; icon: LucideIcon }[] = [
  { id: "all", label: "Barcha kitoblar", icon: Sparkles },
  { id: "reading", label: "O‘qilayotganlar", icon: BookOpen },
  { id: "completed", label: "Tugatilganlar", icon: Trophy },
];

/**
 * Premium kitob — qalin atlas lenta bilan o‘ralgan sovg‘a. Qulflangan holatda
 * hover’da shisha qatlam va «Obuna olish» taklifi ochiladi; ochilgan holatda
 * lenta yechilib, varaq avvalgidek ochilaveradi.
 */
function GiftWrap({ locked }: { locked: boolean }) {
  const uid = useId().replace(/[^a-zA-Z0-9]/g, "");
  const satin = `gs${uid}`;
  const fold = `gf${uid}`;
  const knot = `gk${uid}`;
  return (
    <span className={styles.giftWrap}>
      <span className={styles.giftBandV} aria-hidden="true" />
      <span className={styles.giftBandH} aria-hidden="true" />
      {locked && <span className={styles.giftOverlay} aria-hidden="true" />}
      <svg className={styles.giftBow} viewBox="0 0 140 112" aria-hidden="true">
        <defs>
          <linearGradient id={satin} x1="0" y1="0" x2="1" y2="1">
            <stop offset="0" stopColor="#b02430" />
            <stop offset=".42" stopColor="#d3273a" />
            <stop offset=".72" stopColor="#a3202c" />
            <stop offset="1" stopColor="#7f1d1d" />
          </linearGradient>
          <linearGradient id={fold} x1="0" y1="0" x2="0" y2="1">
            <stop offset="0" stopColor="#881337" />
            <stop offset="1" stopColor="#4a0d12" />
          </linearGradient>
          <linearGradient id={knot} x1="0" y1="0" x2="1" y2="1">
            <stop offset="0" stopColor="#d3273a" />
            <stop offset=".55" stopColor="#a3202c" />
            <stop offset="1" stopColor="#5c1116" />
          </linearGradient>
        </defs>
        {/* Dumlari — qaldirg‘och dumli uchlar, orqada turadi. */}
        <path d="M66 50 C60 66 52 80 40 94 L48 91 L50 102 C60 88 66 72 70 56 Z" fill={`url(#${fold})`} stroke="#4a0d12" strokeWidth=".8" />
        <path d="M74 50 C80 66 88 80 100 94 L92 91 L90 102 C80 88 74 72 70 56 Z" fill={`url(#${fold})`} stroke="#4a0d12" strokeWidth=".8" />
        <path d="M64 56 C58 70 52 82 45 91" fill="none" stroke="#e8838b" strokeWidth="1.6" opacity=".35" strokeLinecap="round" />
        <path d="M76 56 C82 70 88 82 95 91" fill="none" stroke="#e8838b" strokeWidth="1.6" opacity=".35" strokeLinecap="round" />
        {/* Ilmoqlar — tashqi atlas + ichki bukilma soya. */}
        <path d="M66 46 C50 12 12 6 8 30 C5 50 42 56 66 48 Z" fill={`url(#${satin})`} stroke="#5c1116" strokeWidth="1.1" />
        <path d="M74 46 C90 12 128 6 132 30 C135 50 98 56 74 48 Z" fill={`url(#${satin})`} stroke="#5c1116" strokeWidth="1.1" />
        <path d="M64 47 C46 44 24 40 12 31 C16 44 42 52 64 48 Z" fill="#4a0d12" opacity=".5" />
        <path d="M76 47 C94 44 116 40 128 31 C124 44 98 52 76 48 Z" fill="#4a0d12" opacity=".5" />
        <path d="M58 34 C44 16 24 12 14 24 C26 16 46 22 58 34 Z" fill="#ffd9dc" opacity=".22" />
        <path d="M82 34 C96 16 116 12 126 24 C114 16 94 22 82 34 Z" fill="#ffd9dc" opacity=".22" />
        <path d="M60 38 C46 18 22 12 12 26" fill="none" stroke="#f2a0a6" strokeWidth="2.2" opacity=".5" strokeLinecap="round" />
        <path d="M80 38 C94 18 118 12 128 26" fill="none" stroke="#f2a0a6" strokeWidth="2.2" opacity=".5" strokeLinecap="round" />
        <path d="M62 42 C48 22 22 16 13 29" fill="none" stroke="#f6d68a" strokeWidth=".9" opacity=".45" strokeDasharray="3 3" />
        <path d="M78 42 C92 22 118 16 127 29" fill="none" stroke="#f6d68a" strokeWidth=".9" opacity=".45" strokeDasharray="3 3" />
        {/* Tugun — o‘ralgan lenta bo‘lagi, bukilma chiziqlari bilan. */}
        <ellipse cx="70" cy="56" rx="11" ry="3.2" fill="#2a070b" opacity=".35" />
        <path d="M62 38 C66 34 74 34 78 38 C80 44 80 50 78 54 C74 58 66 58 62 54 C60 50 60 44 62 38 Z" fill={`url(#${knot})`} stroke="#4a0d12" strokeWidth="1" />
        <path d="M65 39 C64 45 64 50 65 55" fill="none" stroke="#4a0d12" strokeWidth="1" opacity=".5" />
        <path d="M75 39 C76 45 76 50 75 55" fill="none" stroke="#4a0d12" strokeWidth="1" opacity=".5" />
        <ellipse cx="67" cy="40" rx="4" ry="2.4" fill="#f2a0a6" opacity=".55" />
      </svg>
      <span className={styles.giftTagWrap} aria-hidden="true">
        <span className={styles.giftTag}>Premium</span>
      </span>
      {locked && (
        <span className={styles.giftCta}>
          <span className={styles.giftCtaBadge}>
            <Crown size={12} /> Premium kitob
          </span>
          <span className={styles.giftCtaBtn}>
            <Lock size={13} /> Obuna olish
          </span>
        </span>
      )}
    </span>
  );
}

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

  // Har safar javon boshqacha taxlanadi, lekin bitta ochilish davomida
  // o‘rinlar qotib turadi: filtr yoki izlash tugmasida kitoblar sakramaydi.
  const shelved = useMemo(() => shuffle(stories), []);

  const filtered = shelved.filter((story) => {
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
              <span>Kitoblar javoni</span>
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
                      <div className={styles.firstPage}>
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
                          className={styles.pageDetails}
                          aria-label={`${entry.name} haqida batafsil`}
                        >
                          <h3 className={styles.pageBookTitle}>{entry.name}</h3>
                          <span className={styles.pageArt}>
                            <img
                              src={smallImage(nextPart.cover)}
                              srcSet={imageSrcSet(nextPart.cover)}
                              sizes="(max-width: 640px) 42vw, 220px"
                              alt=""
                              loading="lazy"
                              decoding="async"
                            />
                          </span>
                        </Link>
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
                      <span className={styles.pageBlock} aria-hidden="true" />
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
                        <span className={styles.coverFace}>
                          <ShimmerImage
                            src={nextPart.cover}
                            alt={`${entry.name} muqovasi`}
                            sizes="(max-width: 640px) 42vw, 240px"
                            imgClassName={styles.coverImage}
                            frameClassName={styles.coverShimmer}
                            eager
                          />
                          {seriesCatMeta.theme === "premium" && (
                            <GiftWrap locked={locked} />
                          )}
                          <span className={styles.coverTopBadges}>
                            {seriesCatMeta.theme !== "premium" && (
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
                      Math.round(
                        ((record.page + 1) /
                          (story.pageCount ?? story.pages.length)) *
                          100,
                      ),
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
                    <div className={styles.firstPage}>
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
                        className={styles.pageDetails}
                        aria-label={`${story.title} haqida batafsil`}
                      >
                        <h3 className={styles.pageBookTitle}>{story.title}</h3>
                        <span className={styles.pageArt}>
                          <img
                            src={smallImage(story.cover)}
                            srcSet={imageSrcSet(story.cover)}
                            sizes="(max-width: 640px) 42vw, 220px"
                            alt=""
                            loading="lazy"
                            decoding="async"
                          />
                        </span>
                        <p className={styles.pageText}>
                          {personalize(story.description, child?.name)}
                        </p>
                      </Link>
                      <span className={styles.pageMeta}>
                        {story.pageCount ?? story.pages.length} sahifa · {story.age[0]}–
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
                        <Play size={14} fill="currentColor" />
                        Kitobni o‘qish
                      </Link>
                    </div>
                    <span className={styles.pageBlock} aria-hidden="true" />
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
                      <span className={styles.coverFace}>
                        <ShimmerImage
                          src={story.cover}
                          alt={`${story.title} muqovasi`}
                          sizes="(max-width: 640px) 42vw, 240px"
                          imgClassName={styles.coverImage}
                          frameClassName={styles.coverShimmer}
                          eager
                        />
                        {cardTheme === "premium" && <GiftWrap locked={locked} />}
                        <span className={styles.coverTopBadges}>
                          {cardTheme !== "premium" && (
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
