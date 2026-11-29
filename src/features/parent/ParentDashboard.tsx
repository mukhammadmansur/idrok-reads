import {
  ArrowRight,
  BookOpen,
  CheckCircle2,
  Clock3,
  Plus,
  RefreshCw,
  Users,
} from "lucide-react";
import { useCallback, useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { Avatar } from "../../design-system/Avatar";
import { buttonClass } from "../../design-system/Button";
import { ProgressBar } from "../../design-system/ProgressBar";
import { stories, storyById } from "../../content";
import {
  api,
  ApiError,
  type FamilyOverview,
} from "../../lib/api";
import { getLocalProfiles } from "../../lib/localProfiles";
import { useProgress } from "../../lib/context";
import { useParentAccess } from "./ParentGate";
import styles from "./ParentDashboard.module.css";

const weekdays = ["Yak", "Dsh", "Sesh", "Chor", "Pay", "Jum", "Shan"];

function localToFamilyOverview(locals: ReturnType<typeof getLocalProfiles>): FamilyOverview {
  const today = new Date().toISOString().slice(0, 10);
  const weekDates = Array.from({ length: 7 }, (_, i) => {
    const d = new Date();
    d.setDate(d.getDate() - (6 - i));
    return d.toISOString().slice(0, 10);
  });

  return {
    generatedAt: new Date().toISOString(),
    children: locals.map((local) => {
      const completed = Object.values(local.progress.reading).filter(
        (r) => !!r.completedAt,
      ).length;
      const started = Object.keys(local.progress.reading).length;
      const quizAttempts = Object.keys(local.progress.quizzes).length;
      const quizEntries = Object.values(local.progress.quizzes);
      let totalScore = 0;
      let totalQuestions = 0;
      for (const q of quizEntries) {
        if (q.total > 0) {
          totalScore += q.score;
          totalQuestions += q.total;
        }
      }
      const accuracy =
        totalQuestions > 0
          ? Math.round((totalScore / totalQuestions) * 100)
          : null;
      const totalSeconds = local.activeReadingSeconds ?? 0;

      return {
        profile: {
          id: local.id,
          name: local.name,
          avatar: local.avatarId,
          createdAt: local.createdAt,
        },
        progress: local.progress,
        metrics: {
          started,
          completed,
          quizAttempts,
          accuracy,
          todaySeconds: totalSeconds,
          weekSeconds: totalSeconds,
          totalSeconds,
          lastActiveAt: local.createdAt,
        },
        week: weekDates.map((date) => ({
          date,
          seconds: date === today ? totalSeconds : 0,
          readingEvents: date === today ? started : 0,
          quizAttempts: date === today ? quizAttempts : 0,
        })),
        recent: [],
      };
    }),
  };
}

function duration(seconds: number) {
  const total = Math.max(0, Math.round(seconds));
  if (total >= 3600) {
    const hours = Math.floor(total / 3600);
    const minutes = Math.floor((total % 3600) / 60);
    return `${hours} soat${minutes ? ` ${minutes} daqiqa` : ""}`;
  }
  if (total >= 60) return `${Math.floor(total / 60)} daqiqa`;
  if (total > 0) return `${total} soniya`;
  return "—";
}

function barValue(seconds: number) {
  if (seconds >= 60) return `${Math.floor(seconds / 60)} daq`;
  if (seconds > 0) return `${seconds} s`;
  return "—";
}

function dateTime(value: string) {
  try {
    const parts = Object.fromEntries(
      new Intl.DateTimeFormat("en-GB", {
        timeZone: "Asia/Tashkent",
        day: "2-digit",
        month: "2-digit",
        year: "numeric",
        hour: "2-digit",
        minute: "2-digit",
      })
        .formatToParts(new Date(value))
        .map((part) => [part.type, part.value]),
    );
    return `${parts.day}.${parts.month}.${parts.year}, ${parts.hour}:${parts.minute}`;
  } catch {
    return "—";
  }
}

const dayName = (value: string) =>
  weekdays[new Date(`${value}T12:00:00Z`).getUTCDay()];

export function ParentDashboard() {
  const { user } = useProgress();
  const access = useParentAccess();
  const refreshAccess = access?.refresh;
  const [data, setData] = useState<FamilyOverview | null>(null);
  const [selected, setSelected] = useState<string | null>(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(true);

  const load = useCallback(async () => {
    setBusy(true);
    if (!user) {
      const locals = getLocalProfiles();
      setData(localToFamilyOverview(locals));
      setError("");
      setBusy(false);
      return;
    }
    try {
      const next = await api.family();
      setData(next);
      setError("");
    } catch (cause) {
      setError(
        cause instanceof Error ? cause.message : "Natijalar yuklanmadi.",
      );
      if (cause instanceof ApiError && cause.code === "parent_locked") {
        setData(null);
        await refreshAccess?.();
      }
    } finally {
      setBusy(false);
    }
  }, [refreshAccess, user]);

  useEffect(() => {
    void load();
  }, [load]);

  const child =
    data?.children.find((entry) => entry.profile.id === selected) ??
    data?.children[0];
  const [allBooks, setAllBooks] = useState(false);
  const startedBooks = child
    ? stories.filter((story) => child.progress.reading[story.id])
    : [];
  const listedBooks = allBooks ? stories : startedBooks;

  if (!data)
    return (
      <div className={styles.loading} aria-busy="true">
        <RefreshCw size={24} className={busy ? styles.spin : ""} />
        <p role="status">
          {error ? error : "Yuklanmoqda…"}
        </p>
        {error && (
          <button
            type="button"
            className={styles.retry}
            onClick={() => void load()}
          >
            Qayta urinish
          </button>
        )}
      </div>
    );

  if (data.children.length === 0)
    return (
      <div className={styles.empty}>
        <span className={styles.emptyIcon}>
          <Users size={30} />
        </span>
        <span className={styles.eyebrow}>BIRINCHI QADAM</span>
        <h1>Birinchi farzand profilini qo‘shing</h1>
        <p>
          Ism va qahramonni tanlang — natijalar shu yerda ko‘rinadi.
        </p>
        <Link to="/parent/children" className={buttonClass({ size: "lg" })}>
          Farzandingizni qo‘shing
          <ArrowRight size={18} />
        </Link>
      </div>
    );

  return (
    <div className={styles.page}>
      <header className={styles.heading}>
        <div>
          <h1>Farzandlarim</h1>
          <p>O‘qish va savol-javob natijalari.</p>
        </div>
      </header>

      {/* HORIZONTAL CHILD SELECTOR PILLS */}
      <div className={styles.childSelectorBar}>
        <div
          className={styles.childTabs}
          role="tablist"
          aria-label="Farzandlar ro‘yxati"
        >
          {data.children.map((entry) => {
            const active = child?.profile.id === entry.profile.id;
            return (
              <button
                key={entry.profile.id}
                type="button"
                role="tab"
                aria-selected={active}
                className={`${styles.childPill} ${active ? styles.childPillActive : ""}`}
                onClick={() => {
                  setSelected(entry.profile.id);
                  setAllBooks(false);
                }}
              >
                <Avatar avatar={entry.profile.avatar} size={28} />
                <span>{entry.profile.name}</span>
              </button>
            );
          })}
        </div>

        {data.children.length < 6 && (
          <Link to="/parent/children" className={styles.addChildPill}>
            <Plus size={16} />
            <span>Farzandingizni qo‘shing</span>
          </Link>
        )}
      </div>

      {error && (
        <p className={styles.error} role="alert">
          {error}
        </p>
      )}

      {child && (
        <section
          className={styles.detail}
          aria-label={`${child.profile.name} natijalari`}
        >
          <header className={styles.detailHead}>
            <div className={styles.childSummary}>
              <Avatar avatar={child.profile.avatar} size={44} />
              <div>
                <h2>{child.profile.name}</h2>
                <p className={styles.summaryLead}>
                  {child.metrics.completed > 0
                    ? `${child.metrics.completed} ta kitob o‘qildi`
                    : "Hali kitob boshlanmagan"}
                </p>
              </div>
            </div>
            {child.metrics.lastActiveAt && (
              <span>Oxirgi faollik: {dateTime(child.metrics.lastActiveAt)}</span>
            )}
          </header>

          {/* EXACTLY 3 CLEAN METRIC CARDS */}
          <div className={styles.stats}>
            <div className={styles.stat}>
              <BookOpen size={22} style={{ color: "var(--accent)" }} />
              <strong>{child.metrics.completed}</strong>
              <span>Tugatilgan kitob</span>
            </div>

            <div className={styles.stat}>
              <CheckCircle2 size={22} style={{ color: "var(--accent)" }} />
              <strong>
                {child.metrics.accuracy === null
                  ? "—"
                  : `${child.metrics.accuracy}%`}
              </strong>
              <span>Savol-javob</span>
            </div>

            <div className={styles.stat}>
              <Clock3 size={22} style={{ color: "var(--accent)" }} />
              <strong>
                {duration(
                  child.metrics.weekSeconds || child.metrics.totalSeconds,
                )}
              </strong>
              <span>O‘qish vaqti</span>
            </div>
          </div>

          <div
            className={`${styles.columns} ${child.recent.length ? "" : styles.columnsSingle}`}
          >
            {/* 7-DAY BAR CHART */}
            <section className={styles.panel} aria-labelledby="week-title">
              <div className={styles.panelHead}>
                <div>
                  <h3 id="week-title">So‘nggi 7 kun</h3>
                  <p>Bu hafta: {duration(child.metrics.weekSeconds)}</p>
                </div>
              </div>
              <div
                className={styles.chart}
                role="group"
                aria-label="So‘nggi 7 kun faol o‘qish vaqti"
              >
                {child.week.map((day) => {
                  const peak = Math.max(
                    60,
                    ...child.week.map((entry) => entry.seconds),
                  );
                  return (
                    <div key={day.date} className={styles.day}>
                      <span className={styles.dayValue}>
                        {barValue(day.seconds)}
                      </span>
                      <span className={styles.track} aria-hidden="true">
                        <i
                          style={{
                            height: day.seconds
                              ? `${Math.max(6, (day.seconds / peak) * 100)}%`
                              : 0,
                          }}
                        />
                      </span>
                      <span className={styles.dayLabel}>
                        {dayName(day.date)}
                      </span>
                      <small>
                        {day.date.slice(8)}.{day.date.slice(5, 7)}
                      </small>
                    </div>
                  );
                })}
              </div>
            </section>

            {/* RECENT ACTIVITIES */}
            {child.recent.length > 0 && (
              <section className={styles.panel} aria-labelledby="recent-title">
                <div className={styles.panelHead}>
                  <div>
                    <h3 id="recent-title">Oxirgi harakatlar</h3>
                  </div>
                </div>
                <ol className={styles.recent}>
                  {child.recent.slice(0, 5).map((event, index) => (
                    <li key={`${event.at}:${index}`}>
                      <span className={styles.dot} aria-hidden="true" />
                      <div>
                        <strong>
                          {event.type === "quiz"
                            ? "Savollarga javob berdi"
                            : event.type === "completed"
                              ? "Kitobni tugatdi"
                              : "Kitob o‘qidi"}
                        </strong>
                        <p>
                          {event.type === "quiz"
                            ? event.storyId === "general"
                              ? "Umumiy savollar"
                              : storyById(event.storyId)?.title ?? "Savol-javob"
                            : storyById(event.storyId)?.title ?? "Hikoya"}
                          {event.type === "quiz"
                            ? ` · ${event.score}/${event.total} to‘g‘ri`
                            : ` · ${(event.page ?? 0) + 1}-sahifa`}
                        </p>
                        <time dateTime={event.at}>{dateTime(event.at)}</time>
                      </div>
                    </li>
                  ))}
                </ol>
              </section>
            )}
          </div>

          {/* PER STORY PROGRESS LIST - 0 SONIYA BUG FIXED */}
          <section className={styles.books} aria-labelledby="books-title">
            <div className={styles.panelHead}>
              <div>
                <h3 id="books-title">Kitoblar</h3>
              </div>
              <button
                type="button"
                className={styles.booksToggle}
                onClick={() => setAllBooks((value) => !value)}
                aria-expanded={allBooks}
              >
                {allBooks
                  ? "Faqat boshlanganlar"
                  : `Barchasi (${stories.length})`}
              </button>
            </div>
            {listedBooks.length === 0 ? (
              <p className={styles.note}>
                {child.profile.name} kitob o‘qishni boshlaganda bu yerda
                ko‘rinadi.
              </p>
            ) : (
              <div className={styles.bookList}>
                {listedBooks.map((story) => {
                const record = child.progress.reading[story.id];
                const quiz = child.progress.quizzes[story.id];
                const isCompleted = Boolean(record?.completedAt);
                const percent = isCompleted
                  ? 100
                  : record
                    ? Math.round(
                        ((record.page + 1) / story.pages.length) * 100,
                      )
                    : 0;

                return (
                  <article key={story.id} className={styles.bookRow}>
                    <img src={story.cover} alt="" loading="lazy" />
                    <div className={styles.bookCopy}>
                      <h4>{story.title}</h4>
                      <p>
                        {isCompleted
                          ? "Tugatilgan"
                          : record
                            ? `${record.page + 1}/${story.pages.length} sahifa · davom etmoqda`
                            : "Hali boshlanmagan"}
                      </p>
                      <ProgressBar
                        value={percent}
                        max={100}
                        label={`${story.title} o‘qish jarayoni`}
                      />
                    </div>
                    <div className={styles.bookQuiz}>
                      <span>{percent}%</span>
                      <small>
                        {quiz
                          ? `${quiz.score}/${quiz.total} · ${quiz.attempts} urinish`
                          : "Savol-javob hali yo‘q"}
                      </small>
                    </div>
                  </article>
                );
                })}
              </div>
            )}
          </section>
        </section>
      )}
    </div>
  );
}
