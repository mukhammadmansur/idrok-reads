import {
  ArrowLeft,
  BookOpen,
  Check,
  ChevronLeft,
  ChevronRight,
  Film,
  LockKeyhole,
  Medal,
  MessageCircleQuestion,
  RotateCcw,
  Type,
} from "lucide-react";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Link, useParams } from "react-router-dom";
import { Avatar } from "../../design-system/Avatar";
import { Button, buttonClass } from "../../design-system/Button";
import { CompletionBurst } from "./CompletionBurst";
import { ShimmerImage } from "../../design-system/ShimmerImage";
import { Credit } from "../../design-system/Credit";
import { ProgressBar } from "../../design-system/ProgressBar";
import { Sheet } from "../../design-system/Sheet";
import { nextStoryOf, personalize, storyBySlug, themes } from "../../content";
import { isStoryLocked, isThemeLocked } from "../../content/premium";
import { storyVideo } from "../../content/videos";
import { api, type StoryVideoMap } from "../../lib/api";
import { useProgress } from "../../lib/context";
import { completeStory, recordPage } from "../../lib/progress";
import { backDestination, getBackOrigin } from "../../lib/backNav";
import { useReadingActivity } from "../../lib/useReadingActivity";
import {
  PremiumLockModal,
  PremiumLockScreen,
} from "../premium/PremiumLockModal";
import { ThemeGlyph } from "../theme/ThemeGlyph";
import { WorldCritter } from "../theme/WorldCritter";
import { NotFoundPage } from "../../app/NotFoundPage";
import { StoryBook, type StoryBookHandle } from "./StoryBook";
import { StoryVideoSection } from "./StoryVideoSection";
import styles from "./ReaderPage.module.css";

const sizes = ["Kichik", "O‘rtacha", "Katta"];

const TEXT_SIZE_KEY = "iqro.text_size.v1";

function readTextSize(): number {
  try {
    const saved = Number(localStorage.getItem(TEXT_SIZE_KEY));
    return saved === 1 || saved === 2 ? saved : 0;
  } catch {
    return 0;
  }
}

export function ReaderPage() {
  const { slug } = useParams();
  const { premium, vip, ownedStories } = useProgress();
  const story = storyBySlug(slug);
  if (!story) return <NotFoundPage />;
  if (isStoryLocked(story, { premium, vip, ownedStories }))
    return <PremiumLockScreen title={story.title} kind="story" />;

  return <Reader key={story.id} story={story} />;
}

function Reader({
  story,
}: {
  story: NonNullable<ReturnType<typeof storyBySlug>>;
}) {
  const {
    progress,
    update,
    premium,
    ownedThemes,
    children: profiles,
    selectedChildId,
  } = useProgress();
  const record = progress.reading[story.id];
  const [page, setPage] = useState(() => {
    const start = record?.completedAt ? 0 : (record?.page ?? 0);
    return Math.min(Math.max(0, start), story.pages.length - 1);
  });
  const [textSize, setTextSize] = useState(readTextSize);
  const chooseTextSize = useCallback((index: number) => {
    setTextSize(index);
    try {
      localStorage.setItem(TEXT_SIZE_KEY, String(index));
    } catch {
      // Storage is optional; the chosen size still applies to this book.
    }
  }, []);
  const [motion, setMotion] = useState(
    () => !window.matchMedia("(prefers-reduced-motion: reduce)").matches,
  );
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [lockOpen, setLockOpen] = useState(false);
  const [finished, setFinished] = useState(false);
  const completionTitle = useRef<HTMLHeadingElement>(null);
  const [turning, setTurning] = useState(false);
  const [turnTarget, setTurnTarget] = useState<number | null>(null);
  const [videos, setVideos] = useState<StoryVideoMap>({});
  const [videoLoading, setVideoLoading] = useState(true);
  const [videoError, setVideoError] = useState("");
  const videoRequest = useRef({ value: 0 });
  const book = useRef<StoryBookHandle>(null);
  const child = profiles.find((profile) => profile.id === selectedChildId);
  const personalized = useMemo(
    () => ({
      ...story,
      pages: story.pages.map((page) => ({
        ...page,
        text: personalize(page.text, child?.name),
        alt: personalize(page.alt, child?.name),
      })),
    }),
    [story, child?.name],
  );
  const world = progress.theme === "classic" ? null : progress.theme;
  const current = personalized.pages[page];
  const shown = turnTarget ?? page;
  const last = page === personalized.pages.length - 1;
  const nextStory = nextStoryOf(story);
  const video = storyVideo(story, videos);

  useReadingActivity(story.id, finished);

  useEffect(() => {
    const preference = window.matchMedia("(prefers-reduced-motion: reduce)");
    const change = () => setMotion(!preference.matches);
    preference.addEventListener("change", change);
    return () => preference.removeEventListener("change", change);
  }, []);

  const loadVideos = useCallback(async () => {
    const request = ++videoRequest.current.value;
    setVideoLoading(true);
    setVideoError("");
    try {
      const result = await api.videos();
      if (request === videoRequest.current.value) setVideos(result.videos);
    } catch {
      if (request === videoRequest.current.value)
        setVideoError(
          "Video sozlamalari yuklanmadi. Qayta urinib ko‘rishing yoki savol-javobga o‘tishing mumkin.",
        );
    } finally {
      if (request === videoRequest.current.value) setVideoLoading(false);
    }
  }, []);
  useEffect(() => {
    const tracker = videoRequest.current;
    void loadVideos();
    return () => {
      tracker.value++;
    };
  }, [loadVideos]);

  useEffect(() => {
    if (!finished) update((value) => recordPage(value, story.id, page));
  }, [finished, page, story.id, update]);

  const onTurningChange = useCallback((active: boolean) => {
    setTurning(active);
  }, []);

  const onTurnStart = useCallback((target: number) => {
    setTurnTarget(target);
  }, []);

  const onSettle = useCallback((target: number) => {
    setTurnTarget(null);
    setPage(target);
  }, []);

  const onTurnCancel = useCallback(() => {
    setTurnTarget(null);
  }, []);

  const turnPage = useCallback((direction: -1 | 1) => {
    book.current?.turn(direction);
  }, []);

  useEffect(() => {
    if (settingsOpen || finished) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "ArrowRight") {
        event.preventDefault();
        turnPage(1);
      }
      if (event.key === "ArrowLeft") {
        event.preventDefault();
        turnPage(-1);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [finished, settingsOpen, turnPage]);

  useEffect(() => {
    if (finished) {
      window.scrollTo(0, 0);
      completionTitle.current?.focus({ preventScroll: true });
    }
  }, [finished]);

  const finish = () => {
    update((value) => completeStory(value, story.id, story.pages.length - 1));
    setFinished(true);
  };

  if (finished)
    return (
      <main className={styles.done}>
        <CompletionBurst />
        <div className={styles.doneLayout}>
          <div className={styles.doneHero}>
            <div className={styles.earnedBook}>
              <ShimmerImage
                src={story.cover}
                alt={`${story.title} muqovasi`}
                sizes="140px"
                frameClassName={styles.finishedCover}
                eager
              />
              <span className={styles.medal}>
                <Medal size={36} strokeWidth={1.5} aria-hidden="true" />
              </span>
            </div>
            <span className={styles.doneEyebrow}>HIKOYA TUGADI</span>
            <h1 ref={completionTitle} tabIndex={-1}>
              Barakalla{child ? `, ${child.name}` : ""}!
            </h1>
            <p className={styles.doneLead}>
              «{story.title}»ni o‘qib tugatding!
            </p>
            <span className={styles.rewardBadge}>
              <Medal size={20} aria-hidden="true" /> {story.reward}
            </span>
            <p className={styles.shelfMessage}>
              Kitobing javoningdan joy oldi. Bu yutug‘ing sen bilan qoladi.
            </p>
          </div>
          <div className={styles.doneActions}>
            <Link to="/" className={buttonClass({ size: "lg" })}>
              <BookOpen size={20} />
              <span>Javonimni ko‘rish</span>
            </Link>
            {!progress.quizzes[story.id] ? (
              <Link
                to={`/quiz/${story.id}`}
                className={buttonClass({ variant: "secondary", size: "lg" })}
              >
                <MessageCircleQuestion size={20} />
                <span>Savol-javobni yechish</span>
              </Link>
            ) : nextStory && nextStory.id !== story.id ? (
              <Link
                to={`/story/${nextStory.slug}`}
                className={buttonClass({ size: "lg" })}
              >
                <span>
                  {story.series && nextStory?.series?.id === story.series.id
                    ? "Keyingi qism"
                    : "Keyingi hikoya"}
                </span>
                <ChevronRight size={20} />
              </Link>
            ) : null}
            <button
              type="button"
              className={styles.readAgain}
              onClick={() => {
                setPage(0);
                setFinished(false);
              }}
            >
              <RotateCcw size={20} />
              <span>Yana o‘qish</span>
            </button>
          </div>
          {(video || videoLoading || videoError) && (
            <div className={styles.doneVideo}>
              {!videoLoading && !videoError && video ? (
                <StoryVideoSection video={video} storyTitle={story.title} />
              ) : (
                <section
                  className={styles.videoNotice}
                  aria-labelledby="video-notice-title"
                  aria-busy={videoLoading}
                >
                  <h2 id="video-notice-title">
                    {videoLoading
                      ? "Video tekshirilmoqda…"
                      : videoError
                        ? "Video yuklanmadi"
                        : ""}
                  </h2>
                  <p role={videoError ? "alert" : "status"}>
                    {videoLoading
                      ? "Ota-onang tanlagan videoni tekshiryapmiz."
                      : videoError || ""}
                  </p>
                  {videoError && (
                    <Button
                      variant="secondary"
                      onClick={() => void loadVideos()}
                    >
                      Videoni qayta tekshirish
                    </Button>
                  )}
                </section>
              )}
            </div>
          )}
        </div>
      </main>
    );

  return (
    <div
      className={styles.reader}
      data-theme={progress.theme}
      data-size={textSize}
      data-motion={motion ? "on" : "off"}
    >
      <header className={styles.header}>
        <Link
          to={getBackOrigin() === "world" ? "/" : `/story/${story.slug}`}
          className={styles.back}
          aria-label={
            getBackOrigin() === "world"
              ? backDestination().label
              : "Hikoya sahifasiga qaytish"
          }
        >
          <ArrowLeft size={22} />
        </Link>
        <div className={styles.titleBlock}>
          <strong>{story.title}</strong>
          <span>
            {shown + 1} / {story.pages.length}
          </span>
        </div>
        <div className={styles.headerActions}>
          <button
            type="button"
            className={styles.toolButton}
            aria-label="Matn va muhit sozlamalari"
            onClick={() => setSettingsOpen(true)}
            aria-expanded={settingsOpen}
          >
            <Type size={19} />
            <span>Matn</span>
          </button>
        </div>
      </header>

      <ProgressBar
        value={shown + 1}
        max={story.pages.length}
        label={`${story.title} o‘qish jarayoni`}
        className={styles.progress}
      />

      {video && !finished && (
        <p className={styles.rewardChip} role="status">
          <Film size={17} aria-hidden="true" />
          <span>
            {page < story.pages.length - 1
              ? `Yana ${story.pages.length - (page + 1)} sahifa — multfilm ochiladi!`
              : "Multfilm sovg‘asi tayyor — sahifani yakunla!"}
          </span>
        </p>
      )}

      <div className={styles.stage}>
        {child && (
          <div className={styles.readerChild}>
            <Avatar avatar={child.avatar} size={30} />
            <span>{child.name}</span>
          </div>
        )}
        <p className="sr-only" aria-live="polite">
          {page + 1}-sahifa. {current.text}
        </p>
        {world && (
          <WorldCritter
            world={world}
            variant="reader"
            pulse={page}
            className={styles.critter}
          />
        )}
        <StoryBook
          ref={book}
          story={personalized}
          initialPage={page}
          textSize={textSize}
          onSettled={onSettle}
          onTurnStart={onTurnStart}
          onTurnCancel={onTurnCancel}
          onTurningChange={onTurningChange}
          onOverflow={(direction) => {
            if (direction === 1) finish();
          }}
        />
      </div>

      <footer className={styles.footer}>
        <Button
          variant="secondary"
          size="lg"
          onClick={() => turnPage(-1)}
          disabled={page === 0}
          icon={<ChevronLeft size={21} />}
        >
          Oldingi
        </Button>
        <span className={styles.position} aria-hidden="true">
          {shown + 1} / {story.pages.length}
        </span>
        {last ? (
          <Button
            size="lg"
            onClick={finish}
            disabled={turning}
            iconRight={<Check size={21} />}
          >
            Yakunlash
          </Button>
        ) : (
          <Button
            size="lg"
            onClick={() => turnPage(1)}
            iconRight={<ChevronRight size={21} />}
          >
            Keyingi
          </Button>
        )}
      </footer>

      {/* The same authorship line the shell and the parent panel carry. It
          lives in the strip under the page controls, and the footer gives up
          its own bottom padding for it, so the book keeps its measure. */}
      <Credit className={styles.credit} />

      <Sheet
        open={settingsOpen}
        onClose={() => setSettingsOpen(false)}
        title="O‘qish sozlamalari"
        description="Ko‘zing uchun qulay qilib sozla."
      >
        <div className={styles.settingGroup}>
          <h3>Matn o‘lchami</h3>
          <div
            className={styles.segmented}
            role="group"
            aria-label="Matn o‘lchami"
          >
            {sizes.map((label, index) => (
              <button
                key={label}
                type="button"
                aria-pressed={textSize === index}
                className={textSize === index ? styles.segmentActive : ""}
                onClick={() => chooseTextSize(index)}
              >
                {label}
              </button>
            ))}
          </div>
        </div>
        <div className={styles.settingGroup}>
          <h3>O‘qish muhiti</h3>
          <div className={styles.themeGrid}>
            {themes.map((theme) => {
              const active = progress.theme === theme.id;
              const themeLocked = isThemeLocked(theme.id, {
                premium,
                ownedThemes,
              });
              return (
                <button
                  key={theme.id}
                  type="button"
                  aria-pressed={active}
                  className={active ? styles.themeActive : ""}
                  onClick={() => {
                    if (themeLocked) {
                      // The sheet is a top-layer <dialog>; close it so the
                      // portaled lock modal is not painted underneath.
                      setSettingsOpen(false);
                      setLockOpen(true);
                      return;
                    }
                    update((value) => ({ ...value, theme: theme.id }));
                  }}
                >
                  <ThemeGlyph theme={theme.id} size={20} />
                  <span>{theme.short}</span>
                  {themeLocked ? (
                    <LockKeyhole size={14} />
                  ) : (
                    active && <Check size={16} />
                  )}
                </button>
              );
            })}
          </div>
        </div>
        <p className={styles.note}>
          Matn o‘lchami tanloving barcha kitoblarda saqlanadi — o‘zingga eng
          qulayini tanla.
        </p>
      </Sheet>
      <PremiumLockModal
        open={lockOpen}
        onClose={() => setLockOpen(false)}
        kind="theme"
      />
    </div>
  );
}
