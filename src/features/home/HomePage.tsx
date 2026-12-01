import { Link } from "react-router-dom";
import {
  ArrowRight,
  Clock,
  Flame,
  HelpCircle,
  Play,
  Sparkles,
  Target,
  Trophy,
} from "lucide-react";
import { stories } from "../../content/stories";
import { useProgress } from "../../lib/context";
import { Avatar } from "../../design-system/Avatar";
import { ProgressBar } from "../../design-system/ProgressBar";
import { AhaMomentBanner } from "../onboarding/AhaMomentBanner";
import { WorldCritter } from "../theme/WorldCritter";
import styles from "./HomePage.module.css";

export function HomePage() {
  const { user, children: profileList, selectedChildId, progress } = useProgress();

  const child = profileList.find((p) => p.id === selectedChildId);
  const childName = child?.name || "Kitobxon";
  const childAvatar = child?.avatar || "lion";
  const world = progress.theme === "classic" ? null : progress.theme;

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
    stories.find((s) => !progress.reading[s.id]?.completedAt) || stories[0];

  return (
    <div className={styles.page}>
      {/* 1. GREETING HEADER */}
      <header className={styles.greetingWrap}>
        <div className={styles.greetingLeft}>
          <Avatar avatar={childAvatar} size={58} />
          <div className={styles.greetingText}>
            <h1>Salom, {childName}!</h1>
            <p>Bugun qaysi sehrli olamga sayohat qilamiz?</p>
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
            <img
              src={inProgressStory.cover}
              alt=""
              className={styles.continueCover}
            />
            <div className={styles.continueBody}>
              <span className={styles.continueEyebrow}>QAYTIB KELGANING BILAN!</span>
              <h3 className={styles.continueTitle}>{inProgressStory.title}</h3>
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
            <img
              src={featuredStory.cover}
              alt={featuredStory.title}
              className={styles.heroArt}
            />
          </div>

          <div className={styles.heroContent}>
            <div className={styles.heroMeta}>
              <span>
                <Clock size={14} /> {featuredStory.minutes} daqiqa
              </span>
              <span>•</span>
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

      {/* 4. INTERACTIVE QUIZ TEASER */}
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
