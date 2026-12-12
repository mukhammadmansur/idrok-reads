import {
  useCallback,
  useEffect,
  useState,
  type FormEvent,
  type ReactNode,
} from "react";
import { createPortal } from "react-dom";
import { adminScope } from "./adminRoot";
import { BookOpen, CreditCard, Search, X } from "lucide-react";
import { Button } from "../../design-system/Button";
import {
  api,
  type Entitlement,
  type EntitlementOptions,
  type PricingPlan,
  type SubscriptionInfo,
} from "../../lib/api";
import { errorMessage, formatDateTime } from "./ControlPage";
import styles from "./ControlPage.module.css";

/**
 * The two short dialogs behind «Obuna berish» and «Kitobni ochish».
 *
 * They are deliberately 2-click: the plan/book and the length are pre-selected,
 * there is no free-text or JSON field, and both reuse the existing staff
 * endpoints (/api/control/users/<uid>/subscription and …/entitlements).
 */

export const SUBSCRIPTION_LENGTHS = [
  { days: 30, label: "1 oy" },
  { days: 90, label: "3 oy" },
  { days: 365, label: "1 yil" },
];

const BOOK_LENGTHS = [
  { days: 30, label: "30 kun" },
  { days: 90, label: "90 kun" },
  { days: null, label: "Doimiy" },
];

function DialogShell({
  title,
  subtitle,
  onClose,
  children,
}: {
  title: string;
  subtitle: string;
  onClose: () => void;
  children: ReactNode;
}) {
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  return createPortal(
    <div
      className={styles.modalBackdrop}
      role="dialog"
      aria-modal="true"
      aria-label={title}
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) onClose();
      }}
    >
      <div className={styles.modalCard}>
        <button
          type="button"
          className={styles.modalClose}
          aria-label="Yopish"
          onClick={onClose}
        >
          <X size={15} />
        </button>
        <h2>{title}</h2>
        <p className={styles.modalNote}>{subtitle}</p>
        {children}
      </div>
    </div>,
    // Inside the panel's token scope, never `document.body` — see adminRoot.ts.
    adminScope(),
  );
}

function Chips({
  label,
  value,
  options,
  onChange,
  disabled,
}: {
  label: string;
  value: string;
  options: { value: string; label: string }[];
  onChange: (value: string) => void;
  disabled?: boolean;
}) {
  return (
    <div className={styles.filterRow} role="group" aria-label={label}>
      {options.map((option) => (
        <button
          key={option.value}
          type="button"
          className={value === option.value ? styles.filterActive : ""}
          aria-pressed={value === option.value}
          disabled={disabled}
          onClick={() => onChange(option.value)}
        >
          {option.label}
        </button>
      ))}
    </div>
  );
}

export function SubscriptionDialog({
  userId,
  userName,
  plans,
  current,
  onClose,
  onDone,
}: {
  userId: string;
  userName: string;
  plans: PricingPlan[];
  current: SubscriptionInfo | null;
  onClose: () => void;
  onDone: () => void;
}) {
  const paid = plans.filter((plan) => plan.price > 0);
  const defaultPlan =
    current && paid.some((plan) => plan.slug === current.plan)
      ? current.plan
      : (paid[0]?.slug ?? "");
  const [plan, setPlan] = useState(defaultPlan);
  const [days, setDays] = useState(
    String(
      paid.find((item) => item.slug === defaultPlan)?.period === "/yil"
        ? 365
        : 30,
    ),
  );
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");

  const save = async (event: FormEvent) => {
    event.preventDefault();
    setBusy(true);
    setError("");
    setMessage("");
    try {
      const result = await api.control.grantSubscription(
        userId,
        plan,
        Number(days),
      );
      onDone();
      if (result.takesEffect) {
        onClose();
      } else {
        setMessage(
          "Obuna qo‘shildi, lekin oilaning pullik obunasi avval tugaydi — yangisi shundan keyin ishlaydi.",
        );
      }
    } catch (cause) {
      setError(errorMessage(cause, "Obuna berilmadi."));
    } finally {
      setBusy(false);
    }
  };

  const cancel = async () => {
    setBusy(true);
    setError("");
    setMessage("");
    try {
      await api.control.cancelSubscription(userId);
      setMessage("Obuna bekor qilindi.");
      onDone();
    } catch (cause) {
      setError(errorMessage(cause, "Obuna bekor qilinmadi."));
    } finally {
      setBusy(false);
    }
  };

  return (
    <DialogShell
      title="Obuna berish"
      subtitle={
        userName
          ? `${userName} — tarif va muddatni tanlang.`
          : "Tarif va muddatni tanlang."
      }
      onClose={onClose}
    >
      {current && (
        <p className={styles.dialogCurrent}>
          <CreditCard size={14} />
          <span>
            Amaldagi obuna: <b>{current.planName}</b> ·{" "}
            {formatDateTime(current.expiresAt)} gacha
          </span>
          <Button
            size="sm"
            variant="quiet"
            disabled={busy}
            onClick={() => void cancel()}
          >
            Bekor qilish
          </Button>
        </p>
      )}
      <form className={styles.modalForm} onSubmit={(e) => void save(e)}>
        <label htmlFor="sub-plan">Tarif</label>
        <select
          id="sub-plan"
          value={plan}
          onChange={(e) => {
            setPlan(e.target.value);
            const picked = paid.find((item) => item.slug === e.target.value);
            setDays(picked?.period === "/yil" ? "365" : "30");
          }}
        >
          {paid.map((item) => (
            <option key={item.slug} value={item.slug}>
              {item.name}
            </option>
          ))}
        </select>
        <span className={styles.dialogLabel}>Muddat</span>
        <Chips
          label="Obuna muddati"
          value={days}
          disabled={busy}
          options={SUBSCRIPTION_LENGTHS.map((item) => ({
            value: String(item.days),
            label: item.label,
          }))}
          onChange={setDays}
        />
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
        <Button type="submit" full disabled={busy || !plan}>
          {busy ? "Saqlanmoqda…" : "Saqlash"}
        </Button>
      </form>
    </DialogShell>
  );
}

export function BookDialog({
  userId,
  userName,
  onClose,
  onDone,
}: {
  userId: string;
  userName: string;
  onClose: () => void;
  onDone: () => void;
}) {
  const [options, setOptions] = useState<EntitlementOptions | null>(null);
  const [opened, setOpened] = useState<Entitlement[] | null>(null);
  const [kind, setKind] = useState<"story" | "theme">("story");
  const [key, setKey] = useState("");
  const [days, setDays] = useState("30");
  const [query, setQuery] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");

  const load = useCallback(async () => {
    try {
      const [optionResult, detail] = await Promise.all([
        api.control.entitlementOptions(),
        api.control.user(userId),
      ]);
      setOptions(optionResult);
      setOpened(detail.entitlements);
      setError("");
    } catch (cause) {
      setError(errorMessage(cause, "Ro‘yxat yuklanmadi."));
    }
  }, [userId]);

  useEffect(() => {
    void load();
  }, [load]);

  const items =
    kind === "story"
      ? (options?.stories ?? [])
          .filter((item) =>
            item.title.toLowerCase().includes(query.trim().toLowerCase()),
          )
          .map((item) => ({ value: item.id, label: item.title }))
      : (options?.themes ?? [])
          .filter((item) =>
            item.name.toLowerCase().includes(query.trim().toLowerCase()),
          )
          .map((item) => ({ value: item.id, label: item.name }));

  const save = async (event: FormEvent) => {
    event.preventDefault();
    setBusy(true);
    setError("");
    setMessage("");
    try {
      await api.control.grantEntitlement(userId, {
        kind,
        key,
        days: days === "permanent" ? null : Number(days),
      });
      setMessage("Kitob ochildi.");
      setQuery("");
      await load();
      onDone();
    } catch (cause) {
      setError(errorMessage(cause, "Kitob ochilmadi."));
    } finally {
      setBusy(false);
    }
  };

  const revoke = async (row: Entitlement) => {
    setBusy(true);
    setError("");
    setMessage("");
    try {
      await api.control.revokeEntitlement(userId, row.kind, row.key);
      setMessage(`«${row.title}» yopildi.`);
      await load();
      onDone();
    } catch (cause) {
      setError(errorMessage(cause, "Ruxsat bekor qilinmadi."));
    } finally {
      setBusy(false);
    }
  };

  return (
    <DialogShell
      title="Kitobni ochish"
      subtitle={
        userName
          ? `${userName} — bitta kitob yoki olamni obunasiz ham ochish mumkin.`
          : "Bitta kitob yoki olamni obunasiz ham ochish mumkin."
      }
      onClose={onClose}
    >
      <label className={styles.dialogLabel}>Nima ochilsin?</label>
      <Chips
        label="Nima ochilsin"
        value={kind}
        disabled={busy}
        options={[
          { value: "story", label: "Kitob" },
          { value: "theme", label: "Olam" },
        ]}
        onChange={(value) => {
          setKind(value as "story" | "theme");
          setKey("");
        }}
      />
      <form className={styles.modalForm} onSubmit={(e) => void save(e)}>
        <span className={styles.searchWrap}>
          <Search size={15} />
          <input
            type="search"
            aria-label="Ochiladigan kitob qidirish"
            placeholder={
              kind === "story"
                ? "Nomi bo‘yicha qidirish"
                : "Olam nomi bo‘yicha qidirish"
            }
            value={query}
            onChange={(e) => setQuery(e.target.value)}
          />
        </span>
        <label htmlFor="book-key">{kind === "story" ? "Kitob" : "Olam"}</label>
        <select
          id="book-key"
          aria-label="Ochiladigan obyekt"
          value={key}
          onChange={(e) => setKey(e.target.value)}
        >
          <option value="">Tanlang</option>
          {items.map((item) => (
            <option key={item.value} value={item.value}>
              {item.label}
            </option>
          ))}
        </select>
        {items.length === 0 && options && (
          <p className={styles.modalNote}>Mos element topilmadi.</p>
        )}
        <span className={styles.dialogLabel}>Muddat</span>
        <Chips
          label="Kitob muddati"
          value={days}
          disabled={busy}
          options={BOOK_LENGTHS.map((item) => ({
            value: item.days === null ? "permanent" : String(item.days),
            label: item.label,
          }))}
          onChange={setDays}
        />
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
        <Button type="submit" full disabled={busy || !key}>
          {busy ? "Kutilmoqda…" : "Ochish"}
        </Button>
      </form>

      <h3 className={styles.subHead}>
        <BookOpen size={14} /> Ochilganlar
      </h3>
      {!opened ? (
        <p className={styles.empty}>Yuklanmoqda…</p>
      ) : opened.length === 0 ? (
        <p className={styles.empty}>Hech narsa ochilmagan.</p>
      ) : (
        <div className={styles.entitlementList}>
          {opened.map((row) => (
            <div
              key={`${row.kind}:${row.key}`}
              className={
                row.active
                  ? styles.entitlementCard
                  : `${styles.entitlementCard} ${styles.entitlementExpired}`
              }
            >
              <div>
                <strong>{row.title}</strong>
                <span className={styles.entitlementMeta}>
                  {row.kind === "story" ? "Kitob" : "Olam"} ·{" "}
                  {row.expiresAt
                    ? `${formatDateTime(row.expiresAt)} gacha`
                    : "doimiy"}
                  {row.active ? "" : " · muddati tugagan"}
                </span>
              </div>
              <Button
                size="sm"
                variant="quiet"
                disabled={busy}
                aria-label={`${row.title} ruxsatini bekor qilish`}
                onClick={() => void revoke(row)}
              >
                Bekor qilish
              </Button>
            </div>
          ))}
        </div>
      )}
    </DialogShell>
  );
}
