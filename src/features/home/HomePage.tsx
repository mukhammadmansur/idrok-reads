import {
  ArrowRight,
  BookOpen,
  Check,
  Medal,
  MessageCircleQuestion,
  Sparkles,
  Cat,
  CloudSun,
  Compass,
  Moon,
  Shield,
  Sun,
  Waves,
} from "lucide-react";
import { type CSSProperties, useEffect, useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { buttonClass } from "../../design-system/Button";
import { PageIntro } from "../../design-system/PageIntro";
import { ProgressBar } from "../../design-system/ProgressBar";
import { Sheet } from "../../design-system/Sheet";
import { ShimmerImage } from "../../design-system/ShimmerImage";
import { stories } from "../../content";
import { smallImage } from "../../content/images";
import { isStoryLocked } from "../../content/premium";
import { rememberBackOrigin } from "../../lib/backNav";
import { useProgress } from "../../lib/context";
import { PremiumLockModal } from "../premium/PremiumLockModal";
import {
  readingJourney,
  READING_LEVELS,
  shelfBooks,
  shelfLayout,
} from "../rewards/readingJourney";
import { getChildAge } from "../../lib/childPrefs";
import styles from "./HomePage.module.css";

function StoryEmblem({ id }: { id: string }) {
  const Icon = id.includes("oy-")
    ? Moon
    : id.includes("bulut")
      ? CloudSun
      : id.includes("dengiz")
        ? Waves
        : id.includes("temur")
          ? Shield
          : id.includes("kitty")
            ? Cat
            : id.includes("quyon")
              ? Sun
              : /qaroqchi|pirate|xazina|qoya/.test(id)
                ? Compass
                : Sparkles;
  return <Icon size={19} />;
}

export function HomePage() {
  const {
    progress,
    children: profiles,
    selectedChildId,
    premium,
    vip,
    ownedStories,
  } = useProgress();
  const [params, setParams] = useSearchParams();
  const [lockedTitle, setLockedTitle] = useState<string | null>(null);
  const child = profiles.find((profile) => profile.id === selectedChildId);
  const books = shelfBooks(stories, progress.reading);
  const count = books.length;
  const catalogCount = new Set(stories.map((story) => story.id)).size;
  const journey = readingJourney(count, catalogCount);
  const selected = books.find((story) => story.id === params.get("book"));
  const goal = journey.nextAvailable;
  const layout = shelfLayout(count);
  const unfinished = stories
    .filter(
      (story) =>
        progress.reading[story.id] && !progress.reading[story.id].completedAt,
    )
    .sort(
      (a, b) =>
        Date.parse(progress.reading[b.id].startedAt) -
        Date.parse(progress.reading[a.id].startedAt),
    )[0];
  const ageRange = getChildAge(child?.id)?.split("-").map(Number);
  const recommendations = stories
    .filter(
      (story) =>
        !progress.reading[story.id]?.completedAt && story.id !== unfinished?.id,
    )
    .sort((a, b) => {
      const score = (story: typeof a) =>
        (ageRange && story.age[0] <= ageRange[1] && story.age[1] >= ageRange[0]
          ? 2
          : 0) + (isStoryLocked(story, { premium, vip, ownedStories }) ? 0 : 1);
      return score(b) - score(a);
    })
    .slice(0, 3);

  useEffect(() => {
    rememberBackOrigin("world");
  }, []);

  const selectBook = (id?: string) => {
    const next = new URLSearchParams(params);
    if (id) next.set("book", id);
    else next.delete("book");
    setParams(next, { replace: true });
  };

  return (
    <div className={styles.page}>
      <PageIntro
        eyebrow="SENING KICHIK KUTUBXONANG"
        title={`Salom, ${child?.name ?? "Kitobxon"}!`}
        description={"Har bir kitob — sen kashf qilgan yangi olam."}
        actions={
          count > 0 && (
            <span className={styles.stat}>
              <BookOpen size={17} aria-hidden="true" />
              {count} ta kitob javoningda
            </span>
          )
        }
      />

      {unfinished && (
        <Link
          to={`/read/${unfinished.slug}`}
          className={styles.continueReading}
        >
          <ShimmerImage
            src={unfinished.cover}
            alt=""
            sizes="56px"
            frameClassName={styles.continueCover}
            eager
          />
          <div>
            <span>HIKOYANG SENI KUTYAPTI</span>
            <strong>{unfinished.title}</strong>
          </div>
          <span className={styles.continueAction}>
            Davom ettirish <ArrowRight size={18} aria-hidden="true" />
          </span>
        </Link>
      )}

      <section
        className={styles.shelfSection}
        aria-labelledby="my-shelf-title"
        style={{ "--cabinet-width": `${layout.width}px` } as CSSProperties}
      >
        <div className={styles.sectionHead}>
          <div>
            <h2 id="my-shelf-title">Mening kitob javonim</h2>
            <p>
              {count
                ? "Bir kitobni tanla: yana o‘qi yoki savollarini esla."
                : "Katta sarguzashtlar bitta kitobdan boshlanadi."}
            </p>
          </div>
          <Link to="/library" className={styles.libraryLink}>
            Hikoya tanlash <ArrowRight size={17} aria-hidden="true" />
          </Link>
        </div>
        <div className={styles.cabinetArea}>
          <div
            className={styles.bookshelf}
            data-capacity={layout.capacity}
            data-shelf-rows={layout.rows}
          >
            {count ? (
              <ul
                className={styles.shelfBooks}
                aria-label="O‘qib tugatilgan kitoblar"
              >
                {books.map((story, index) => (
                  <li key={story.id} className={styles.shelfSlot}>
                    <button
                      type="button"
                      className={`${styles.bookSpine} ${selected?.id === story.id ? styles.bookSelected : ""}`}
                      style={
                        {
                          "--book-height": `${174 + (index % 4) * 8}px`,
                          "--book-lean": `${[-2, 0, 1, -1, 2][index % 5]}deg`,
                        } as CSSProperties
                      }
                      onClick={() => selectBook(story.id)}
                      aria-label={`${story.title} — javondan olish`}
                      aria-haspopup="dialog"
                      aria-expanded={selected?.id === story.id}
                    >
                      <img
                        className={styles.spineArtwork}
                        src={smallImage(story.cover)}
                        alt=""
                        loading="lazy"
                        draggable={false}
                      />
                      <span className={styles.spineShade} aria-hidden="true" />
                      <span className={styles.spineCrest} aria-hidden="true">
                        <StoryEmblem id={story.id} />
                      </span>
                      <span className={styles.spineTitle}>{story.title}</span>
                      <BookOpen
                        className={styles.spineMark}
                        size={16}
                        aria-hidden="true"
                      />
                    </button>
                  </li>
                ))}
              </ul>
            ) : (
              <div className={styles.emptyShelf}>
                <BookOpen size={42} strokeWidth={1.4} aria-hidden="true" />
                <h3>Birinchi kitobingni kutyapmiz</h3>
                <p>
                  Hikoyani o‘qib, «Yakunlash»ni bosganingda kitobing javonga
                  qo‘shiladi.
                </p>
                <Link to="/library" className={buttonClass({ size: "lg" })}>
                  Birinchi hikoyani tanlash{" "}
                  <ArrowRight size={18} aria-hidden="true" />
                </Link>
              </div>
            )}
          </div>
          <p className={styles.cabinetLabel}>
            {layout.capacity === 5
              ? "Birinchi tokchang · 5 ta kitob uchun"
              : "Javoning kitoblaring bilan birga o‘smoqda"}
          </p>
        </div>
        {count > 0 && (
          <p className={styles.shelfNote}>
            <Check size={16} aria-hidden="true" />
            Qayta o‘qisang ham kitobing va yutug‘ing shu yerda qoladi.
          </p>
        )}
      </section>

      <section className={styles.journey} aria-labelledby="reading-level-title">
        <div className={styles.journeyCopy}>
          <span className={styles.levelIcon}>
            <Medal size={28} aria-hidden="true" />
          </span>
          <div>
            <span className={styles.eyebrow}>SENING KITOBXONLIK YO‘LING</span>
            <h2 id="reading-level-title">{journey.title}</h2>
            <p>
              {goal
                ? `${goal.title} bo‘lishingga yana ${goal.count - count} ta kitob qoldi.`
                : count
                  ? "O‘qigan hikoyalaringga qayt. Har safar yangi narsa topishing mumkin."
                  : "Birinchi hikoyangni tugat — u shu javondan joy oladi."}
            </p>
          </div>
        </div>
        {goal && (
          <div className={styles.goal}>
            <div className={styles.goalLabels}>
              <span>Keyingi bosqich</span>
              <strong>
                {count} / {goal.count} kitob
              </strong>
            </div>
            <ProgressBar
              value={count}
              max={goal.count}
              label={`${goal.title} bosqichiga yetish`}
            />
          </div>
        )}
      </section>

      {recommendations.length > 0 && (
        <section
          className={styles.recommendations}
          aria-labelledby="next-stories-title"
        >
          <div className={styles.sectionHead}>
            <div>
              <h2 id="next-stories-title">Keyingi sarguzashting</h2>
              <p>Javoningga qaysi hikoya qo‘shiladi?</p>
            </div>
          </div>
          <div className={styles.recommendationList}>
            {recommendations.map((story) => (
              <Link
                key={story.id}
                to={`/read/${story.slug}`}
                className={styles.recommendationCard}
                onClick={(event) => {
                  if (isStoryLocked(story, { premium, vip, ownedStories })) {
                    event.preventDefault();
                    setLockedTitle(story.title);
                  }
                }}
              >
                <ShimmerImage
                  src={story.cover}
                  alt=""
                  sizes="72px"
                  frameClassName={styles.recommendationCover}
                />
                <div>
                  <strong>{story.title}</strong>
                  <span>
                    {story.age[0]}–{story.age[1]} yosh · {story.category}
                  </span>
                </div>
                <ArrowRight size={17} aria-hidden="true" />
              </Link>
            ))}
          </div>
        </section>
      )}

      <details className={styles.levels}>
        <summary>
          <Sparkles size={18} aria-hidden="true" />
          Kitobxonlik bosqichlari
        </summary>
        <p className={styles.levelsNote}>
          Bosqichlar jami o‘qib tugatilgan turli kitoblar bo‘yicha ochiladi.
        </p>
        <ol className={styles.levelList}>
          {READING_LEVELS.map((level) => {
            const reached = count >= level.count;
            return (
              <li
                key={level.count}
                className={reached ? styles.levelReached : ""}
              >
                <span className={styles.levelState}>
                  {reached ? (
                    <Check size={18} aria-label="Erishilgan" />
                  ) : (
                    <span aria-hidden="true">{level.count}</span>
                  )}
                </span>
                <div>
                  <h3>{level.title}</h3>
                  <p>
                    Jami {level.count} ta kitob
                    {!reached && level.count > catalogCount
                      ? " · yangi kitoblar qo‘shilganda"
                      : ""}
                  </p>
                </div>
              </li>
            );
          })}
        </ol>
      </details>

      {count > 0 && (
        <details className={styles.earnedBadges}>
          <summary>
            <Medal size={18} aria-hidden="true" />
            Nishonlarim <span>{count}</span>
          </summary>
          <ul className={styles.badgeList}>
            {books.map((story) => (
              <li key={story.id}>
                <Medal size={19} aria-hidden="true" />
                <div>
                  <strong>{story.reward}</strong>
                  <span>{story.title}</span>
                </div>
                <button
                  type="button"
                  onClick={() => selectBook(story.id)}
                  aria-label={`${story.title} kitobini ko‘rish`}
                >
                  Ko‘rish <ArrowRight size={16} aria-hidden="true" />
                </button>
              </li>
            ))}
          </ul>
        </details>
      )}

      <Sheet
        open={!!selected}
        onClose={() => selectBook()}
        title={selected?.title ?? "Javondagi kitob"}
        description="Bu hikoya sening javoningdan joy olgan."
      >
        {selected && (
          <div className={styles.selectedBook}>
            <ShimmerImage
              src={selected.cover}
              alt={`${selected.title} muqovasi`}
              sizes="160px"
              frameClassName={styles.selectedCover}
              eager
            />
            <span className={styles.earnedReward}>
              <Medal size={17} aria-hidden="true" />
              {selected.reward}
            </span>
            <p>{selected.subtitle}</p>
            <div className={styles.bookActions}>
              <Link
                to={`/read/${selected.slug}`}
                className={buttonClass({ size: "lg", full: true })}
                onClick={(event) => {
                  if (isStoryLocked(selected, { premium, vip, ownedStories })) {
                    event.preventDefault();
                    selectBook();
                    setLockedTitle(selected.title);
                  }
                }}
              >
                <BookOpen size={20} aria-hidden="true" />
                Qayta o‘qish
              </Link>
              <Link
                to={`/quiz/${selected.id}`}
                className={buttonClass({
                  variant: "secondary",
                  size: "lg",
                  full: true,
                })}
              >
                <MessageCircleQuestion size={20} aria-hidden="true" />
                Savollar bilan mustahkamlash
              </Link>
            </div>
          </div>
        )}
      </Sheet>
      <PremiumLockModal
        open={lockedTitle !== null}
        onClose={() => setLockedTitle(null)}
        kind="story"
        title={lockedTitle ?? undefined}
      />
    </div>
  );
}
