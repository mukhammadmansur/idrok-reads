import { useEffect, useMemo } from "react";
import { Link } from "react-router-dom";
import {
  ArrowRight,
  Film,
  Flame,
  HelpCircle,
  Play,
  Sparkles,
  Target,
  Trophy,
} from "lucide-react";
import { stories } from "../../content/stories";
import type { Story } from "../../content/types";
import { storyVideo } from "../../content/videos";
import { useProgress } from "../../lib/context";
import { getChildAge } from "../../lib/childPrefs";
import { Avatar } from "../../design-system/Avatar";
import { ProgressBar } from "../../design-system/ProgressBar";
import { ShimmerImage } from "../../design-system/ShimmerImage";
import { AhaMomentBanner } from "../onboarding/AhaMomentBanner";
import { WorldCritter } from "../theme/WorldCritter";
import { rememberBackOrigin } from "../../lib/backNav";
import { shuffle } from "../../lib/shuffle";
import styles from "./HomePage.module.css";

export function HomePage() {
  const { user, children: profileList, selectedChildId, progress } = useProgress();

  useEffect(() => {
    rememberBackOrigin("home");
  }, []);

  const child = profileList.find((p) => p.id === selectedChildId);
  const childName = child?.name || "Kitobxon";
  const childAvatar = child?.avatar || "lion";
  const world = progress.theme === "classic" ? null : progress.theme;

  // Tanlanish va javon har yangi ochilishda qayta taxlanadi; yosh va
  // o‘qilmaganlik mezonlari ustunlik qilaveradi, tartib esa takrorlanmaydi.
  const shelved = useMemo(() => shuffle(stories), []);

  // In-progress story
  const inProgressStory = stories
    .filter(
      (story) =>
        progress.reading[story.id] && !progress.reading[story.id].completedAt,
    )
    .sort(
      (a, b) =>
        Date.parse(progress.reading[b.id].startedAt) -
        Date.parse(progress.reading[a.id].startedAt),
    )[0];

  // Stats
  const completedCount = stories.filter(
    (story) => progress.reading[story.id]?.completedAt,
  ).length;
  const badgesCount = completedCount;

  // Featured spotlight story (first non-completed story or first story)
  const featuredStory =
    shelved.find((s) => !progress.reading[s.id]?.completedAt) || shelved[0];

  // "For you" shelf: age-matched, unread stories first (3-4 covers).
  const ageGroup = getChildAge(child?.id);
  const ageRange = ageGroup ? ageGroup.split("-").map(Number) : null;
  const matchesAge = (story: Story) =>
    !ageRange || (story.age[0] <= ageRange[1] && story.age[1] >= ageRange[0]);
  const shelfBooks = shelved
    .filter((story) => story.id !== featuredStory?.id)
    .sort((a, b) => {
      const rank = (story: Story) =>
        (matchesAge(story) ? 2 : 0) +
        (progress.reading[story.id]?.completedAt ? 0 : 1);
      return rank(b) - rank(a);
    })
    .slice(0, 4);

  return (
    <div className={styles.page}>
      {/* 1. GREETING HEADER */}
      <header className={styles.greetingWrap}>
        <div className={styles.greetingLeft}>
          <Avatar avatar={childAvatar} size={58} />
          <div className={styles.greetingText}>
            <h1>Salom, {childName}!</h1>
            <p>
              {world
                ? "Bugun qaysi olamga sayohat qilamiz?"
                : "Bugun qaysi hikoyani kashf qilamiz?"}
            </p>
          </div>
          {world && (
            <WorldCritter
              world={world}
              variant="inline"
              className={styles.greetingBuddy}
            />
          )}
        </div>

        <div className={styles.statsRow}>
          <span className={styles.statBadge}>
            <Sparkles size={15} style={{ color: "#d97706" }} />
            {completedCount} ta tugatilgan
          </span>
          <span className={styles.statBadge}>
            <Trophy size={15} style={{ color: "#2563eb" }} />
            {badgesCount} ta nishon
          </span>
        </div>
      </header>

      {/* Post-story Aha-moment prompt for unauthenticated families */}
      {!user && completedCount > 0 && (
        <AhaMomentBanner childName={childName} />
      )}

      {/* 2. CONTINUE READING (IF ACTIVE) */}
      {inProgressStory && (
        <section className={styles.continueSection} aria-label="O‘qishni davom ettirish">
          <div className={styles.shelfHeader}>
            <h2 className={styles.shelfTitle}>
              <Flame size={20} style={{ color: "var(--warm)" }} />
              O‘qishni davom ettiramiz!
            </h2>
          </div>

          <Link
            to={`/read/${inProgressStory.slug}`}
            className={styles.continueCard}
          >
            <ShimmerImage
              src={inProgressStory.cover}
              alt=""
              sizes="130px"
              imgClassName={styles.continueCover}
            />
            <div className={styles.continueBody}>
              <span className={styles.continueEyebrow}>QAYTIB KELGANING BILAN!</span>
              <h3 className={styles.continueTitle}>{inProgressStory.title}</h3>
              {storyVideo(inProgressStory) && (
                <span className={styles.videoBadge}>
                  <Film size={11} />
                  Oxirida multfilm sovg‘a
                </span>
              )}
              <div className={styles.continueProgressWrap}>
                <ProgressBar
                  value={progress.reading[inProgressStory.id].page + 1}
                  max={inProgressStory.pages.length}
                  label={`${inProgressStory.title} jarayoni`}
                />
              </div>
            </div>
            <span className={styles.continueActionBtn}>
              Davom ettirish <ArrowRight size={17} />
            </span>
          </Link>
        </section>
      )}

      {/* 3. HERO FEATURED STORY */}
      {featuredStory && (
        <Link
          to={`/story/${featuredStory.slug}`}
          className={styles.heroSpotlight}
        >
          <div className={styles.heroArtWrap}>
            <span className={styles.heroBadge}>
              <Sparkles size={13} />
              Kunning ertagi
            </span>
            <ShimmerImage
              src={featuredStory.cover}
              alt={featuredStory.title}
              sizes="(max-width: 700px) 92vw, 520px"
              imgClassName={styles.heroArt}
              frameClassName={styles.heroShimmer}
            />
          </div>

          <div className={styles.heroContent}>
            <div className={styles.heroMeta}>
              <span>
                <Target size={14} /> {featuredStory.age[0]}–{featuredStory.age[1]} yosh
              </span>
              <span>•</span>
              <span>{featuredStory.category}</span>
            </div>
            <h2 className={styles.heroTitle}>{featuredStory.title}</h2>
            <p className={styles.heroSubtitle}>{featuredStory.description}</p>
            <span className={styles.heroCta}>
              <Play size={18} fill="currentColor" />
              Birga o‘qiymiz!
            </span>
          </div>
        </Link>
      )}

      {/* 4. "FOR YOU" SHELF */}
      {shelfBooks.length > 0 && (
        <section className={styles.shelfSection} aria-label="Senga mos hikoyalar">
          <div className={styles.shelfHeader}>
            <h2 className={styles.shelfTitle}>
              <Sparkles size={20} style={{ color: "#d97706" }} />
              Senga mos hikoyalar
            </h2>
          </div>
          <div className={styles.shelf}>
            {shelfBooks.map((story) => {
              const hasVideo = !!storyVideo(story);
              return (
                <Link
                  key={story.id}
                  to={`/story/${story.slug}`}
                  className={styles.shelfCard}
                >
                  <ShimmerImage
                    src={story.cover}
                    alt={story.title}
                    sizes="220px"
                    imgClassName={styles.shelfCover}
                  />
                  <span className={styles.shelfCardTitle}>{story.title}</span>
                  <span className={styles.shelfMeta}>
                    <span>{story.age[0]}–{story.age[1]} yosh</span>
                    {hasVideo && (
                      <span className={styles.videoBadge}>
                        <Film size={11} />
                        Multfilm
                      </span>
                    )}
                  </span>
                </Link>
              );
            })}
          </div>
        </section>
      )}

      {/* 5. INTERACTIVE QUIZ TEASER */}
      <section className={styles.quizTeaser} aria-label="Savol-javob">
        <div className={styles.quizTeaserLeft}>
          <div className={styles.quizIconBox}>
            <HelpCircle size={28} />
          </div>
          <div className={styles.quizTeaserText}>
            <h2>Zukko kitobxon viktorinasi!</h2>
            <p>
              Ertaklarni qanchalik eslab qolding? Savollarga javob ber va
              yulduzchalarni to‘pla!
            </p>
          </div>
        </div>
        <Link to="/quiz" className={styles.quizTeaserCta}>
          Savol-javobni boshlash <ArrowRight size={18} />
        </Link>
      </section>
    </div>
  );
}
