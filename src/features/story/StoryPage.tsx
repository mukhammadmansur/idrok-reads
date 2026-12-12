import {
  ArrowLeft,
  BookOpen,
  Check,
  MessageCircleQuestion,
  Play,
  RotateCcw,
  Users,
} from "lucide-react";
import { Link, useParams } from "react-router-dom";
import { useState } from "react";
import { buttonClass } from "../../design-system/Button";
import { ShimmerImage } from "../../design-system/ShimmerImage";
import { personalize, stories, storyBySlug } from "../../content";
import { imageSrcSet, smallImage } from "../../content/images";
import { isStoryLocked } from "../../content/premium";
import { useProgress } from "../../lib/context";
import { PremiumLockModal } from "../premium/PremiumLockModal";
import { NotFoundPage } from "../../app/NotFoundPage";
import { backDestination } from "../../lib/backNav";
import styles from "./StoryPage.module.css";

export function StoryPage() {
  const { slug } = useParams();
  const story = storyBySlug(slug);
  const { progress, premium, vip, ownedStories, children, selectedChildId } =
    useProgress();
  const childName = children.find(
    (child) => child.id === selectedChildId,
  )?.name;
  const [lockOpen, setLockOpen] = useState(false);
  const back = backDestination();
  if (!story) return <NotFoundPage />;
  const locked = isStoryLocked(story, { premium, vip, ownedStories });
  const seriesParts = story.series
    ? stories
        .filter((item) => item.series?.id === story.series?.id)
        .sort((a, b) => (a.series?.part ?? 0) - (b.series?.part ?? 0))
    : [];

  const record = progress.reading[story.id];
  const completed = !!record?.completedAt;
  const started = !!record && !completed;
  const label = completed
    ? "Qayta o‘qish"
    : started
      ? "Davom etish"
      : "O‘qishni boshlash";
  const Icon = completed ? RotateCcw : Play;

  return (
    <div className={styles.page}>
      <PremiumLockModal
        open={lockOpen}
        onClose={() => setLockOpen(false)}
        kind="story"
        title={story.title}
      />
      <Link to={back.to} className={styles.back}>
        <ArrowLeft size={20} />
        {back.label}
      </Link>

      <div className={styles.layout}>
        <div className={styles.bookShell}>
          <div className={styles.bookBody}>
            <div className={styles.coverWrap}>
              <div className={styles.coverInset}>
                <ShimmerImage
                  src={story.cover}
                  alt={`${story.title} muqovasi`}
                  sizes="(max-width: 700px) 70vw, 320px"
                  imgClassName={styles.cover}
                  eager
                />
                <div className={styles.coverTitle}>
                  <h1>{story.title}</h1>
                  <p className={styles.coverSubtitle}>{story.subtitle}</p>
                  {story.series && (
                    <span className={styles.coverSeries}>
                      {story.series.name} · {story.series.part}-qism
                    </span>
                  )}
                </div>
              </div>
              <span className={styles.bookPages} aria-hidden="true" />
              <span className={styles.ribbon}>{story.category}</span>
            </div>
          </div>
          {completed && (
            <p className={styles.completed}>
              <Check size={14} />
              O‘qib tugatilgan
            </p>
          )}
        </div>

        <div className={styles.detail}>
          <div className={styles.meta}>
            <span>
              <BookOpen size={17} />
              {story.pageCount ?? story.pages.length} sahifa
            </span>
            <span>
              <Users size={17} />
              {story.age[0]}–{story.age[1]} yosh
            </span>
          </div>

          {started && (
            <p className={styles.resumeNote}>
              Sen {record.page + 1}-sahifada to‘xtagansan. Davom ettiramizmi?
            </p>
          )}

          <div className={styles.actions}>
            {locked ? (
              <button
                type="button"
                onClick={() => setLockOpen(true)}
                className={buttonClass({ size: "lg", full: true })}
              >
                <Icon size={20} />
                <span>Premium — ochish</span>
              </button>
            ) : (
              <Link
                to={`/read/${story.slug}`}
                className={buttonClass({ size: "lg", full: true })}
              >
                <Icon size={20} />
                <span>{label}</span>
              </Link>
            )}
            {completed && (
              <Link
                to={`/quiz/${story.id}`}
                className={buttonClass({
                  variant: "secondary",
                  size: "lg",
                  full: true,
                })}
              >
                <MessageCircleQuestion size={20} />
                <span>Savollarni yechish</span>
              </Link>
            )}
          </div>

          <p className={styles.description}>
            {personalize(story.description, childName)}
          </p>

          {seriesParts.length > 1 && (
            <section
              className={styles.shelf}
              aria-labelledby="more-books-title"
            >
              <div className={styles.shelfHeading}>
                <BookOpen size={19} />
                <h2 id="more-books-title">Qo‘shimcha qismlar</h2>
                <span>{story.series?.name}</span>
              </div>
              <div className={styles.shelfRow}>
                {seriesParts.map((part) => (
                  <Link
                    key={part.id}
                    to={`/story/${part.slug}`}
                    className={`${styles.shelfBook} ${
                      part.id === story.id ? styles.shelfBookActive : ""
                    }`}
                    aria-current={part.id === story.id ? "page" : undefined}
                  >
                    <span className={styles.shelfCover}>
                      <img
                        src={smallImage(part.cover)}
                        srcSet={imageSrcSet(part.cover)}
                        sizes="96px"
                        alt={`${part.title} muqovasi`}
                        loading="lazy"
                        decoding="async"
                      />
                      <span className={styles.shelfNum}>
                        {progress.reading[part.id]?.completedAt ? (
                          <Check size={13} />
                        ) : (
                          part.series?.part
                        )}
                      </span>
                    </span>
                    <span className={styles.shelfTitle}>{part.title}</span>
                  </Link>
                ))}
              </div>
            </section>
          )}

          <div className={styles.about}>
            <h2>Bu hikoya haqida</h2>
            <p>
              {story.title} — {story.subtitle.toLocaleLowerCase()} haqidagi
              original hikoya. Har bir sahifada katta rasm va oson o‘qiladigan
              matn bor.
            </p>
            <p className={styles.reward}>
              Oxirigacha o‘qisang, «{story.reward}» nishoni ochiladi.
            </p>
          </div>
        </div>
      </div>
    </div>
  );
}
