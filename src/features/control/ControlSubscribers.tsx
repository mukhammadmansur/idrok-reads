import { useCallback, useEffect, useState } from "react";
import {
  ChevronLeft,
  ChevronRight,
  CreditCard,
  Search,
  UserRound,
} from "lucide-react";
import { Button } from "../../design-system/Button";
import {
  api,
  type ControlSubscriber,
  type ControlSubscriberList,
  type PricingPlan,
  type SubscriptionInfo,
} from "../../lib/api";
import { errorMessage, formatDateTime } from "./ControlPage";
import { SubscriptionDialog } from "./GrantDialogs";
import styles from "./ControlPage.module.css";

const PAGE_SIZE = 30;

const FILTERS: {
  value: "active" | "expired" | "all";
  label: string;
  countKey?: "active" | "expired";
}[] = [
  { value: "active", label: "Faol", countKey: "active" },
  { value: "expired", label: "Muddati o‘tgan", countKey: "expired" },
  { value: "all", label: "Barchasi" },
];

/** Obunachilar — every family that has ever had a subscription, one row each. */
export function ControlSubscribers() {
  const [status, setStatus] = useState<"active" | "expired" | "all">("active");
  const [query, setQuery] = useState("");
  const [search, setSearch] = useState("");
  const [offset, setOffset] = useState(0);
  const [data, setData] = useState<ControlSubscriberList | null>(null);
  const [error, setError] = useState("");
  const [busyId, setBusyId] = useState("");
  const [message, setMessage] = useState("");
  const [plans, setPlans] = useState<PricingPlan[]>([]);
  const [picked, setPicked] = useState<ControlSubscriber | null>(null);
  const [reloadKey, setReloadKey] = useState(0);

  useEffect(() => {
    api.pricing()
      .then((result) => setPlans(result.plans))
      .catch(() => undefined);
  }, []);

  useEffect(() => {
    const timer = window.setTimeout(() => {
      setSearch(query.trim());
      setOffset(0);
    }, 300);
    return () => window.clearTimeout(timer);
  }, [query]);

  const load = useCallback(async () => {
    try {
      setData(await api.control.subscribers(status, search, offset, PAGE_SIZE));
      setError("");
    } catch (cause) {
      setError(errorMessage(cause, "Obunachilar yuklanmadi."));
    }
  }, [status, search, offset]);

  useEffect(() => {
    void load();
  }, [load, reloadKey]);

  const reload = () => setReloadKey((key) => key + 1);

  const cancel = async (row: ControlSubscriber) => {
    if (
      !window.confirm(
        `${row.name || row.phone || row.email || "Bu oila"} obunasi bekor qilinsinmi?`,
      )
    )
      return;
    setBusyId(row.userId);
    setMessage("");
    setError("");
    try {
      await api.control.cancelSubscription(row.userId);
      setMessage("Obuna bekor qilindi.");
      reload();
    } catch (cause) {
      setError(errorMessage(cause, "Obuna bekor qilinmadi."));
    } finally {
      setBusyId("");
    }
  };

  const rows = data?.subscriptions ?? [];
  // The dialog reads the row from the reloaded list so its badge follows every
  // save instead of a stale snapshot.
  const fresh = picked
    ? (rows.find((row) => row.userId === picked.userId) ?? picked)
    : null;
  const current: SubscriptionInfo | null = fresh?.active
    ? {
        plan: fresh.plan,
        planName: fresh.planName,
        provider: fresh.provider,
        maxChildren: null,
        expiresAt: fresh.expiresAt,
      }
    : null;

  return (
    <section className={styles.section}>
      <div className={styles.usersBar}>
        <div className={styles.filterRow} role="group" aria-label="Obuna holati">
          {FILTERS.map((item) => {
            const count = item.countKey ? data?.counts[item.countKey] : undefined;
            return (
              <button
                key={item.value}
                type="button"
                className={status === item.value ? styles.filterActive : ""}
                aria-pressed={status === item.value}
                onClick={() => {
                  setStatus(item.value);
                  setOffset(0);
                }}
              >
                {item.label}
                {count !== undefined ? ` (${count})` : ""}
              </button>
            );
          })}
        </div>
        <div className={styles.searchWrap}>
          <Search size={15} />
          <input
            type="search"
            placeholder="Ism, telefon yoki e-mail"
            aria-label="Obunachi qidirish"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
          />
        </div>
      </div>
      {message && (
        <p className={styles.success} role="status">
          {message}
        </p>
      )}
      {error && (
        <p className={styles.error} role="alert">
          {error}
        </p>
      )}
      {!data && !error ? (
        <p className={styles.empty}>Yuklanmoqda…</p>
      ) : rows.length === 0 ? (
        <p className={styles.empty}>
          {status === "active"
            ? "Faol obunali oila yo‘q."
            : status === "expired"
              ? "Muddati o‘tgan obunachi yo‘q."
              : "Obunachi topilmadi."}
        </p>
      ) : (
        <div className={styles.requestList}>
          {rows.map((row) => (
            <article key={row.userId} className={styles.requestCard}>
              <div className={styles.requestHead}>
                <strong>
                  <UserRound size={14} />{" "}
                  {row.name || row.phone || row.email || "Ismsiz"}
                </strong>
                <span
                  className={`${styles.statusChip} ${
                    row.active ? styles.status_active : styles.status_expired
                  }`}
                >
                  {row.active ? `${row.daysLeft} kun qoldi` : "Muddati o‘tgan"}
                </span>
              </div>
              <p className={styles.requestMeta}>
                {row.phone ?? row.email ?? "—"} · <b>{row.planName}</b> ·{" "}
                {formatDateTime(row.createdAt).slice(0, 10)} →{" "}
                {formatDateTime(row.expiresAt).slice(0, 10)} · manba:{" "}
                {row.provider}
                {row.grants ? ` · ochiq kitob/olam: ${row.grants}` : ""}
              </p>
              <div className={styles.actionRow}>
                <Button
                  size="sm"
                  icon={<CreditCard size={14} />}
                  disabled={busyId === row.userId}
                  onClick={() => setPicked(row)}
                >
                  {row.active ? "Obunani almashtirish" : "Obuna belgilash"}
                </Button>
                {row.active && (
                  <Button
                    size="sm"
                    variant="quiet"
                    disabled={busyId === row.userId}
                    onClick={() => void cancel(row)}
                  >
                    {busyId === row.userId ? "Kutilmoqda…" : "Bekor qilish"}
                  </Button>
                )}
              </div>
            </article>
          ))}
        </div>
      )}
      {data && data.total > PAGE_SIZE && (
        <div className={styles.pager}>
          <Button
            size="sm"
            variant="quiet"
            icon={<ChevronLeft size={15} />}
            disabled={offset === 0}
            onClick={() => setOffset(Math.max(0, offset - PAGE_SIZE))}
          >
            Oldingi
          </Button>
          <span>
            {offset + 1}–{Math.min(offset + PAGE_SIZE, data.total)} /{" "}
            {data.total}
          </span>
          <Button
            size="sm"
            variant="quiet"
            iconRight={<ChevronRight size={15} />}
            disabled={offset + PAGE_SIZE >= data.total}
            onClick={() => setOffset(offset + PAGE_SIZE)}
          >
            Keyingi
          </Button>
        </div>
      )}
      {fresh && (
        <SubscriptionDialog
          userId={fresh.userId}
          userName={fresh.name || fresh.phone || fresh.email || ""}
          plans={plans}
          current={current}
          onClose={() => setPicked(null)}
          onDone={reload}
        />
      )}
    </section>
  );
}
