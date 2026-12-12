import {
  ArrowRight,
  BookOpen,
  Check,
  Crown,
  LockKeyhole,
  Medal,
  MessageCircleQuestion,
  Sparkles,
  Star,
  Trophy,
} from "lucide-react";
import { Link } from "react-router-dom";
import { useState } from "react";
import { buttonClass } from "../../design-system/Button";
import { PageIntro } from "../../design-system/PageIntro";
import { ProgressBar } from "../../design-system/ProgressBar";
import { ShimmerImage } from "../../design-system/ShimmerImage";
import { stories } from "../../content";
import { isStoryLocked } from "../../content/premium";
import { useProgress } from "../../lib/context";
import { PremiumLockModal } from "../premium/PremiumLockModal";
import styles from "./RewardsPage.module.css";

const milestoneIcons = [Star, Sparkles, Crown];

function buildMilestones(total: number) {
  const half = Math.max(2, Math.round(total / 2));
  const counts = [...new Set([1, half, total].sort((a, b) => a - b))];
  const meta = [
    { title: "Birinchi qadam", note: "Bitta hikoyani oxirigacha o‘qiding." },
    { title: "Ishqiboz kitobxon", note: "Kutubxonaning yarmi ortda qoldi!" },
    { title: "Hikoyalar ustasi", note: "Kutubxonadagi barcha hikoyalar seniki." },
  ];
  return counts.map((count, index) => ({
    count,
    title: meta[Math.min(index, meta.length - 1)].title,
    note:
      count === total
        ? meta[2].note
        : count === half
          ? meta[1].note
          : meta[0].note,
    icon: milestoneIcons[Math.min(index, milestoneIcons.length - 1)],
  }));
}

export function RewardsPage() {
  const {
    progress,
    children: profiles,
    selectedChildId,
    premium,
    vip,
    ownedStories,
  } = useProgress();
  const [lockedTitle, setLockedTitle] = useState<string | null>(null);
  const child = profiles.find((profile) => profile.id === selectedChildId);
  const completed = stories.filter(
    (story) => progress.reading[story.id]?.completedAt,
  );
  const count = completed.length;
  // Badge totals follow the live catalog: every story has its own badge.
  const total = stories.length;
  const milestones = buildMilestones(total);
  const next = milestones.find((milestone) => milestone.count > count);
  const percent = Math.min(100, Math.round((count / total) * 100));

  return (
    <div className={styles.page}>
      <PageIntro
        eyebrow="SENING YUTUQLARING"
        title="Har bir sahifa — yangi yulduz"
        description="Nishonlar shoshilmasdan ochiladi. Eng muhimi — o‘qishdan zavq olish."
        actions={
          <span className={styles.stat}>
            <Trophy size={16} />
            {count} / {total} nishon
          </span>
        }
      />

      <section className={styles.hero} aria-labelledby="reward-progress">
        <div className={styles.heroTop}>
          <span className={styles.heroIcon}>
            <Medal size={36} strokeWidth={1.5} />
          </span>
          <div>
            <span className={styles.eyebrow}>
              {child ? `${child.name.toLocaleUpperCase()}NING YO‘LI` : "SENING YO‘LING"}
            </span>
            <h2 id="reward-progress">
              {next
                ? `Keyingi maqsad: ${next.title}`
                : "Barcha asosiy nishonlar ochilgan!"}
            </h2>
            <p>
              {next
                ? `${next.count} ta hikoya tugatishga ${next.count - count} ta qoldi.`
                : "Endi savollarni yechib, bilimingni ham sinab ko‘rishing mumkin."}
            </p>
          </div>
          <span className={styles.bigCount}>
            {count}
            <small> / {total}</small>
          </span>
        </div>
        <ProgressBar value={count} max={total} label="Nishonlar jarayoni" />
        <div className={styles.heroFooter}>
          <span>{percent}% yo‘l bosildi</span>
          <Link to="/" className={styles.heroLink}>
            {completed.length ? "Yana hikoya tanlash" : "Birinchi hikoyani tanlash"}
            <ArrowRight size={17} />
          </Link>
        </div>
      </section>

      <section aria-labelledby="milestones-title" className={styles.section}>
        <div className={styles.sectionHead}>
          <div>
            <h2 id="milestones-title">Bosqichlar</h2>
            <p>Har bir tugatilgan hikoya yangi nishon olib keladi.</p>
          </div>
        </div>
        <div className={styles.milestones}>
          {milestones.map((milestone) => {
            const unlocked = count >= milestone.count;
            const Icon = milestone.icon;
            return (
              <article
                key={milestone.count}
                className={`${styles.milestone} ${
                  unlocked ? styles.unlocked : ""
                } ${next?.count === milestone.count ? styles.current : ""}`}
              >
                <span className={styles.milestoneIcon}>
                  {unlocked ? <Icon size={24} /> : <LockKeyhole size={22} />}
                </span>
                <div>
                  <span className={styles.milestoneCount}>
                    {milestone.count} ta hikoya
                  </span>
                  <h3>{milestone.title}</h3>
                  <p>{milestone.note}</p>
                </div>
                <span className={styles.milestoneState}>
                  {unlocked ? (
                    <Check size={17} aria-hidden="true" />
                  ) : (
                    <LockKeyhole size={15} aria-hidden="true" />
                  )}
                  <span className="sr-only">
                    {unlocked ? "Ochilgan" : "Hali yopiq"}
                  </span>
                </span>
              </article>
            );
          })}
        </div>
      </section>

      <section aria-labelledby="badges-title" className={styles.section}>
        <div className={styles.sectionHead}>
          <div>
            <h2 id="badges-title">Hikoya nishonlari</h2>
            <p>Har bir hikoyaning o‘z mukofoti bor.</p>
          </div>
          <span className={styles.count}>{count} ta ochilgan</span>
        </div>
        <div className={styles.badges}>
          {stories.map((story) => {
            const record = progress.reading[story.id];
            const unlocked = !!record?.completedAt;
            const storyPercent = unlocked
              ? 100
              : record
                ? Math.round(((record.page + 1) / story.pages.length) * 100)
                : 0;
            const storyLocked = isStoryLocked(story, {
              premium,
              vip,
              ownedStories,
            });
            return (
              <article
                key={story.id}
                className={`${styles.badge} ${unlocked ? styles.badgeOpen : ""}`}
              >
                <div className={styles.badgeTop}>
                  <ShimmerImage
                    src={story.cover}
                    sizes="180px"
                    alt=""
                    frameClassName={styles.badgeShimmer}
                    loadedOpacity={0.9}
                  />
                  <span className={styles.badgeMedal}>
                    {unlocked ? <Medal size={22} /> : <LockKeyhole size={18} />}
                  </span>
                </div>
                <div className={styles.badgeBody}>
                  <span className={styles.badgeLabel}>NISHON</span>
                  <h3>{story.reward}</h3>
                  <p className={styles.badgeStory}>{story.title}</p>
                  <ProgressBar
                    value={storyPercent}
                    max={100}
                    label={`${story.title} nishoniga yetish`}
                  />
                  <div className={styles.badgeFooter}>
                    <span>
                      {unlocked
                        ? "Ochilgan"
                        : record
                          ? `${storyPercent}% o‘qildi`
                          : "Hali boshlanmagan"}
                    </span>
                    <Link
                      to={
                        unlocked || storyLocked
                          ? `/story/${story.slug}`
                          : `/read/${story.slug}`
                      }
                      className={styles.badgeLink}
                      onClick={(event) => {
                        if (storyLocked) {
                          event.preventDefault();
                          setLockedTitle(story.title);
                        }
                      }}
                    >
                      {unlocked
                        ? "Qayta o‘qish"
                        : storyLocked
                          ? "Premium"
                          : "O‘qishni boshlash"}
                      <ArrowRight size={15} />
                    </Link>
                  </div>
                </div>
              </article>
            );
          })}
        </div>
      </section>

      <PremiumLockModal
        open={lockedTitle !== null}
        onClose={() => setLockedTitle(null)}
        kind="story"
        title={lockedTitle ?? undefined}
      />

      <section className={styles.quiz}>
        <span className={styles.quizIcon}>
          <MessageCircleQuestion size={26} />
        </span>
        <div>
          <h2>Bilimingni ham sinab ko‘r</h2>
          <p>Umumiy savollar hamma uchun ochiq. Kitob savollari esa o‘qilgandan keyin.</p>
        </div>
        <Link to="/quiz" className={buttonClass({ size: "lg" })}>
          <span>Savol-javob</span>
          <ArrowRight size={18} />
        </Link>
      </section>

      <p className={styles.note}>
        <BookOpen size={16} />
        {next
          ? `Keyingi nishon uchun yana ${next.count - count} ta hikoya kerak.`
          : "Kutubxonadagi barcha hikoyalar o‘qildi. Ajoyib ish!"}
      </p>
    </div>
  );
}
