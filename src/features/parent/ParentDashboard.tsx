import {
  ArrowRight,
  BookOpen,
  CalendarDays,
  CheckCircle2,
  Clock3,
  Flame,
  LockKeyhole,
  Plus,
  RefreshCw,
  Send,
  Sparkles,
  Users,
  X,
} from "lucide-react";
import { useCallback, useEffect, useState } from "react";
import { createPortal } from "react-dom";
import { Link } from "react-router-dom";
import { Avatar } from "../../design-system/Avatar";
import { buttonClass } from "../../design-system/Button";
import { ProgressBar } from "../../design-system/ProgressBar";
import { ShimmerImage } from "../../design-system/ShimmerImage";
import { stories, storyById } from "../../content";
import {
  api,
  ApiError,
  type FamilyChild,
  type FamilyOverview,
} from "../../lib/api";
import { getLocalProfiles } from "../../lib/localProfiles";
import { useProgress } from "../../lib/context";
import { useParentAccess } from "./ParentGate";
import styles from "./ParentDashboard.module.css";

const weekdays = ["Yak", "Dsh", "Sesh", "Chor", "Pay", "Jum", "Shan"];

type RangeId = 7 | 30 | "all";

const rangeOptions: { id: RangeId; label: string }[] = [
  { id: 7, label: "7 kun" },
  { id: 30, label: "1 oy" },
  { id: "all", label: "Butun davr" },
];

function canUseRange(entitledDays: number | null, range: RangeId) {
  if (range === 7) return true;
  if (entitledDays === null) return true;
  return range === 30 && entitledDays >= 30;
}

function localDayKey(date: Date) {
  const month = `${date.getMonth() + 1}`.padStart(2, "0");
  const day = `${date.getDate()}`.padStart(2, "0");
  return `${date.getFullYear()}-${month}-${day}`;
}

function buildChart(child: FamilyChild, range: RangeId) {
  const history = child.history?.length ? child.history : child.week;
  const byDate = new Map(history.map((entry) => [entry.date, entry.seconds]));
  if (range === "all" && history.length === 0) return [];
  let count: number = range === "all" ? 7 : range;
  if (range === "all") {
    const dates = history.map((entry) => entry.date).sort();
    const first = new Date(`${dates[0]}T12:00:00`);
    const span =
      Math.floor((Date.now() - first.getTime()) / 86400000) + 1;
    count = Math.min(Math.max(span, 7), 366);
  }
  const points: { date: string; seconds: number }[] = [];
  for (let index = count - 1; index >= 0; index -= 1) {
    const date = new Date();
    date.setDate(date.getDate() - index);
    const key = localDayKey(date);
    points.push({ date: key, seconds: byDate.get(key) ?? 0 });
  }
  return points;
}

const TELEGRAM_KEY = "iqro.telegram_report.v1";

function readTelegram(userId?: string | null) {
  try {
    return localStorage.getItem(`${TELEGRAM_KEY}.${userId ?? "guest"}`);
  } catch {
    return null;
  }
}

function writeTelegram(userId: string | undefined | null, value: string | null) {
  try {
    const key = `${TELEGRAM_KEY}.${userId ?? "guest"}`;
    if (value) localStorage.setItem(key, value);
    else localStorage.removeItem(key);
  } catch {
    // Storage is optional; the handle only powers the demo card.
  }
}

function localToFamilyOverview(locals: ReturnType<typeof getLocalProfiles>): FamilyOverview {
  const today = localDayKey(new Date());
  const weekDates = Array.from({ length: 7 }, (_, i) => {
    const d = new Date();
    d.setDate(d.getDate() - (6 - i));
    return localDayKey(d);
  });

  return {
    generatedAt: new Date().toISOString(),
    children: locals.map((local) => {
      const completed = Object.values(local.progress.reading).filter(
        (r) => !!r.completedAt,
      ).length;
      const started = Object.keys(local.progress.reading).length;
      const quizEntries = Object.values(local.progress.quizzes);
      const quizAttempts = quizEntries.reduce(
        (sum, q) => sum + (q.attempts || 1),
        0,
      );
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

      const week = weekDates.map((date) => ({
        date,
        seconds: date === today ? totalSeconds : 0,
        readingEvents: date === today ? started : 0,
        quizAttempts: date === today ? quizAttempts : 0,
      }));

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
        week,
        history: week,
        recent: [],
      };
    }),
    report: { days: 7 },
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
  const { user, premium } = useProgress();
  const access = useParentAccess();
  const refreshAccess = access?.refresh;
  const [data, setData] = useState<FamilyOverview | null>(null);
  const [selected, setSelected] = useState<string | null>(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(true);
  const [range, setRange] = useState<RangeId>(7);
  const [upgrade, setUpgrade] = useState<"report" | "telegram" | null>(null);
  const [telegram, setTelegram] = useState<string | null>(() =>
    readTelegram(user?.id),
  );
  const [telegramOpen, setTelegramOpen] = useState(false);
  const [telegramInput, setTelegramInput] = useState("");
  const [telegramError, setTelegramError] = useState("");

  useEffect(() => {
    setTelegram(readTelegram(user?.id));
  }, [user?.id]);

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
  // Single source of truth: child.progress.reading — the same record the
  // Kitoblar list below is built from, so the summary can never contradict it.
  const startedBooks = child
    ? stories.filter((story) => child.progress.reading[story.id])
    : [];
  const readingNow = child
    ? startedBooks.find((story) => {
        const record = child.progress.reading[story.id];
        return record && !record.completedAt;
      })
    : undefined;
  const listedBooks = allBooks ? stories : startedBooks;
  const entitledDays = data?.report ? data.report.days : 7;
  const chart = child ? buildChart(child, range) : [];
  const chartTotal = chart.reduce((sum, day) => sum + day.seconds, 0);
  const chartPeak = Math.max(60, ...chart.map((day) => day.seconds));
  const activeDays = chart.filter((day) => day.seconds > 0).length;
  const averageSeconds = activeDays ? Math.round(chartTotal / activeDays) : 0;
  const bestDay = chart.reduce<{ date: string; seconds: number } | null>(
    (best, day) => (!best || day.seconds > best.seconds ? day : best),
    null,
  );

  const saveTelegram = () => {
    const value = telegramInput.trim().replace(/^@/, "");
    if (!/^[A-Za-z0-9_]{4,32}$/.test(value)) {
      setTelegramError("Kamida 4 ta belgi: harflar, raqamlar yoki _");
      return;
    }
    const handle = `@${value}`;
    writeTelegram(user?.id, handle);
    setTelegram(handle);
    setTelegramOpen(false);
    setTelegramInput("");
    setTelegramError("");
  };

  const removeTelegram = () => {
    writeTelegram(user?.id, null);
    setTelegram(null);
    setTelegramOpen(false);
    setTelegramInput("");
    setTelegramError("");
  };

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
                  {readingNow ? (
                    <>
                      «{readingNow.title}» —{" "}
                      {(child.progress.reading[readingNow.id]?.page ?? 0) + 1}/
                      {readingNow.pages.length} sahifa · davom etmoqda
                    </>
                  ) : startedBooks.length > 0 ? (
                    `${startedBooks.length} ta kitob o‘qib tugatildi`
                  ) : (
                    "Hali kitob boshlanmagan"
                  )}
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

          {/* CALM 3-SECOND WEEKLY SUMMARY STRIP */}
          <div className={styles.calmStrip}>
            <span className={styles.calmIcon} aria-hidden="true">
              <Sparkles size={15} />
            </span>
            <p>
              {chartTotal === 0
                ? "Bu hafta hali o‘qish yo‘q. Birinchi hikoyani boshlab ko‘rishsa, bu yerda kunlik natijalar ko‘rinadi."
                : `Bu hafta ${activeDays} kun o‘qidi, jami ${duration(chartTotal)}` +
                  (averageSeconds
                    ? ` — kuniga o‘rtacha ${duration(averageSeconds)}`
                    : "") +
                  (bestDay?.seconds
                    ? ` · eng faol kun ${dayName(bestDay.date)}`
                    : "") +
                  "."}
            </p>
          </div>

          <div
            className={`${styles.columns} ${child.recent.length ? "" : styles.columnsSingle}`}
          >
            {/* ACTIVITY CHART WITH PLAN-AWARE RANGE */}
            <section className={styles.panel} aria-labelledby="week-title">
              <div className={styles.panelHead}>
                <div>
                  <h3 id="week-title">O‘qish faolligi</h3>
                  <p>
                    {range === 7
                      ? "So‘nggi 7 kun"
                      : range === 30
                        ? "So‘nggi 30 kun"
                        : "Butun tarix"}{" "}
                    · {chartTotal > 0 ? duration(chartTotal) : "hali yo‘q"}
                  </p>
                </div>
                <div
                  className={styles.ranges}
                  role="tablist"
                  aria-label="Hisobot davri"
                >
                  {rangeOptions.map((option) => {
                    const allowed = canUseRange(entitledDays, option.id);
                    return (
                      <button
                        key={option.id}
                        type="button"
                        role="tab"
                        aria-selected={range === option.id}
                        className={`${styles.rangeBtn} ${range === option.id ? styles.rangeActive : ""}`}
                        onClick={() => {
                          if (allowed) setRange(option.id);
                          else setUpgrade("report");
                        }}
                      >
                        {!allowed && <LockKeyhole size={11} />}
                        {option.label}
                      </button>
                    );
                  })}
                </div>
              </div>

              <div className={styles.activitySummary} aria-label="O‘qish xulosi">
                <div className={styles.activityMetric}>
                  <span className={styles.activityIcon}>
                    <CalendarDays size={16} />
                  </span>
                  <div>
                    <strong>{activeDays} kun</strong>
                    <small>Faol o‘qish</small>
                  </div>
                </div>
                <div className={styles.activityMetric}>
                  <span className={styles.activityIcon}>
                    <Clock3 size={16} />
                  </span>
                  <div>
                    <strong>{duration(averageSeconds)}</strong>
                    <small>Faol kunlar o‘rtacha</small>
                  </div>
                </div>
                <div className={styles.activityMetric}>
                  <span className={styles.activityIcon}>
                    <Flame size={16} />
                  </span>
                  <div>
                    <strong>
                      {bestDay?.seconds
                        ? `${dayName(bestDay.date)}, ${bestDay.date.slice(8)}.${bestDay.date.slice(5, 7)}`
                        : "Hali yo‘q"}
                    </strong>
                    <small>
                      {bestDay?.seconds
                        ? `Eng faol kun · ${duration(bestDay.seconds)}`
                        : "Birinchi o‘qish kutilmoqda"}
                    </small>
                  </div>
                </div>
              </div>

              {chartTotal === 0 || chart.length === 0 ? (
                <div className={styles.chartEmpty}>
                  <BookOpen size={24} />
                  <strong>Bu davrda o‘qish hali yo‘q</strong>
                  <p>{child.profile.name} o‘qigan kunlar shu yerda ko‘rinadi.</p>
                </div>
              ) : (
                <div className={styles.chartScroll}>
                  <div
                    className={styles.chart}
                    role="group"
                    aria-label="O‘qish faolligi diagrammasi"
                    style={{
                      gridTemplateColumns: `repeat(${chart.length}, minmax(${chart.length > 7 ? 30 : 0}px, 1fr))`,
                    }}
                  >
                    {chart.map((day, index) => {
                      const step = Math.max(1, Math.ceil(chart.length / 6));
                      const showLabel =
                        chart.length <= 7 ||
                        index === 0 ||
                        index === chart.length - 1 ||
                        index % step === 0;
                      return (
                        <div
                          key={day.date}
                          className={`${styles.day} ${
                            day.seconds ? styles.dayActive : styles.dayZero
                          } ${
                            bestDay?.date === day.date && day.seconds
                              ? styles.dayBest
                              : ""
                          }`}
                          title={`${day.date}: ${duration(day.seconds)}`}
                          aria-label={`${day.date}: ${duration(day.seconds)}`}
                        >
                          <span className={styles.dayValue}>
                            {chart.length <= 7 ? barValue(day.seconds) : ""}
                          </span>
                          <span className={styles.track} aria-hidden="true">
                            <i
                              style={{
                                height: day.seconds
                                  ? `${Math.max(6, (day.seconds / chartPeak) * 100)}%`
                                  : 0,
                              }}
                            />
                          </span>
                          <span className={styles.dayLabel}>
                            {showLabel ? dayName(day.date) : "\u00a0"}
                          </span>
                          <small>
                            {showLabel
                              ? `${day.date.slice(8)}.${day.date.slice(5, 7)}`
                              : "\u00a0"}
                          </small>
                        </div>
                      );
                    })}
                  </div>
                </div>
              )}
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

          <section className={styles.telegramCard} aria-label="Telegram hisobot">
            <span className={styles.telegramIcon}>
              <Send size={18} />
            </span>
            <div className={styles.telegramCopy}>
              <strong>Telegramga haftalik hisobot</strong>
              <p>
                {!premium
                  ? "Premium tarifda o‘qish hisoboti Telegramga keladi."
                  : telegram
                    ? `${telegram} · har hafta (demo)`
                    : "Hisobotni Telegram’ga ulang — ixtiyoriy."}
              </p>
            </div>
            {premium ? (
              <button
                type="button"
                className={styles.telegramBtn}
                onClick={() => {
                  setTelegramInput(telegram ?? "");
                  setTelegramError("");
                  setTelegramOpen(true);
                }}
              >
                {telegram ? "Boshqarish" : "Ulash"}
              </button>
            ) : (
              <button
                type="button"
                className={styles.telegramBtn}
                onClick={() => setUpgrade("telegram")}
              >
                <LockKeyhole size={13} />
                Obuna olish
              </button>
            )}
          </section>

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
                    <ShimmerImage
                      src={story.cover}
                      sizes="72px"
                      alt=""
                      frameClassName={styles.bookShimmer}
                    />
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

      {upgrade &&
        createPortal(
          <div
            className={styles.upgradeBackdrop}
            role="dialog"
            aria-modal="true"
            onClick={() => setUpgrade(null)}
          >
            <div
              className={styles.upgradeCard}
              onClick={(event) => event.stopPropagation()}
            >
              <span className={styles.upgradeIcon}>
                <LockKeyhole size={26} />
              </span>
              <h2>
                {upgrade === "report"
                  ? "To‘liqroq hisobot"
                  : "Telegram hisobot"}
              </h2>
              <p>
                {upgrade === "report"
                  ? "1 oylik va butun davr statistikasi Premium tarifda ochiladi."
                  : "Har hafta hisobot Telegramga avtomatik keladi — Premium tarifda."}
              </p>
              <Link
                to="/parent/shop"
                className={styles.upgradeCta}
                onClick={() => setUpgrade(null)}
              >
                Obunani ko‘rish
              </Link>
              <button
                type="button"
                className={styles.upgradeDismiss}
                onClick={() => setUpgrade(null)}
              >
                Keyinroq
              </button>
            </div>
          </div>,
          document.body,
        )}

      {telegramOpen &&
        createPortal(
          <div
            className={styles.upgradeBackdrop}
            role="dialog"
            aria-modal="true"
            onClick={() => setTelegramOpen(false)}
          >
            <div
              className={styles.upgradeCard}
              onClick={(event) => event.stopPropagation()}
            >
              <button
                type="button"
                className={styles.modalClose}
                onClick={() => setTelegramOpen(false)}
                aria-label="Yopish"
              >
                <X size={16} />
              </button>
              <span className={styles.telegramIcon}>
                <Send size={20} />
              </span>
              <h2>Telegram hisobot</h2>
              <p>
                Telegram username’ingizni kiriting. Demo: bot tez orada
                ulanadi.
              </p>
              <input
                className={styles.tgInput}
                value={telegramInput}
                onChange={(event) => setTelegramInput(event.target.value)}
                placeholder="@username"
                autoComplete="off"
              />
              {telegramError && (
                <p className={styles.modalError}>{telegramError}</p>
              )}
              <button
                type="button"
                className={styles.upgradeCta}
                onClick={saveTelegram}
              >
                Saqlash
              </button>
              {telegram && (
                <button
                  type="button"
                  className={styles.upgradeDismiss}
                  onClick={removeTelegram}
                >
                  Ulanishni o‘chirish
                </button>
              )}
            </div>
          </div>,
          document.body,
        )}
    </div>
  );
}
