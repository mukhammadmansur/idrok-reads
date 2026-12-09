import {
  useCallback,
  useEffect,
  useState,
  type FormEvent,
} from "react";
import { Link } from "react-router-dom";
import {
  ArrowRight,
  Baby,
  BadgeDollarSign,
  BookOpen,
  Check,
  Copy,
  CreditCard,
  Eye,
  EyeOff,
  FileClock,
  Inbox,
  LayoutDashboard,
  LogOut,
  RefreshCw,
  Search,
  ShieldCheck,
  UserRound,
  Users,
} from "lucide-react";
import { Button } from "../../design-system/Button";
import {
  api,
  type ControlAuditEntry,
  type ControlOverview,
} from "../../lib/api";
import { useProgress } from "../../lib/context";
import { ControlUsers } from "./ControlUsers";
import { ControlSubscribers } from "./ControlSubscribers";
import { ControlRequests } from "./ControlRequests";
import { ControlBooks } from "./ControlBooks";
import { ControlPricing } from "./ControlPricing";
import styles from "./ControlPage.module.css";

export function formatDateTime(isoValue: string | null): string {
  if (!isoValue) return "—";
  const date = new Date(isoValue);
  const pad = (value: number) => String(value).padStart(2, "0");
  return `${pad(date.getDate())}.${pad(date.getMonth() + 1)}.${date.getFullYear()} ${pad(date.getHours())}:${pad(date.getMinutes())}`;
}

export function errorMessage(cause: unknown, fallback: string): string {
  return cause instanceof Error ? cause.message : fallback;
}

export function TempPasswordBox({ value }: { value: string }) {
  const [copied, setCopied] = useState(false);
  return (
    <div className={styles.tempBox} role="status">
      <p>Vaqtinchalik parol (faqat bir marta ko‘rsatiladi):</p>
      <div className={styles.tempRow}>
        <code>{value}</code>
        <Button
          size="sm"
          variant="secondary"
          icon={copied ? <Check size={15} /> : <Copy size={15} />}
          onClick={() => {
            void navigator.clipboard
              ?.writeText(value)
              .then(() => setCopied(true))
              .catch(() => undefined);
          }}
        >
          {copied ? "Nusxalandi" : "Nusxalash"}
        </Button>
      </div>
      <p className={styles.tempNote}>
        Foydalanuvchiga xavfsiz kanal orqali yetkazing. Birinchi kirishda parolni
        almashtirish so‘raladi.
      </p>
    </div>
  );
}

function ControlLogin() {
  const { login } = useProgress();
  const [identifier, setIdentifier] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    setBusy(true);
    setError("");
    try {
      await login(identifier.trim(), password);
    } catch (cause) {
      setError(errorMessage(cause, "Kirish amalga oshmadi."));
    } finally {
      setBusy(false);
    }
  };

  return (
    <main className={styles.loginPage}>
      <form className={styles.loginCard} onSubmit={(e) => void submit(e)}>
        <span className={styles.loginIcon}>
          <ShieldCheck size={26} />
        </span>
        <h1>Boshqaruv paneli</h1>
        <p>Faqat xodimlar uchun. Hisobingiz bilan kiring.</p>
        <label htmlFor="control-identifier">Telefon yoki e-mail</label>
        <input
          id="control-identifier"
          type="text"
          autoComplete="username"
          required
          value={identifier}
          onChange={(e) => setIdentifier(e.target.value)}
        />
        <label htmlFor="control-password">Parol</label>
        <div className={styles.passwordWrap}>
          <input
            id="control-password"
            type={showPassword ? "text" : "password"}
            autoComplete="current-password"
            required
            value={password}
            onChange={(e) => setPassword(e.target.value)}
          />
          <button
            type="button"
            className={styles.reveal}
            aria-label={showPassword ? "Parolni yashirish" : "Parolni ko‘rsatish"}
            onClick={() => setShowPassword((v) => !v)}
          >
            {showPassword ? <EyeOff size={17} /> : <Eye size={17} />}
          </button>
        </div>
        {error && (
          <p className={styles.error} role="alert">
            {error}
          </p>
        )}
        <Button type="submit" size="lg" full disabled={busy}>
          {busy ? "Kutilmoqda…" : "Kirish"}
        </Button>
        <Link to="/" className={styles.backLink}>
          Saytga qaytish
        </Link>
      </form>
    </main>
  );
}

const statCards = [
  { key: "parents", label: "Ota-onalar", icon: Users },
  { key: "children", label: "Farzandlar", icon: Baby },
  { key: "activeSubscriptions", label: "Faol obunalar", icon: CreditCard },
  { key: "todayRegistrations", label: "Bugungi ro‘yxatlar", icon: UserRound },
  { key: "pendingRequests", label: "Yangi arizalar", icon: Inbox },
] as const;

function ControlDashboard({ onOpenRequests }: { onOpenRequests: () => void }) {
  const [data, setData] = useState<ControlOverview | null>(null);
  const [error, setError] = useState("");
  const [nameQuery, setNameQuery] = useState("");

  const load = useCallback(async () => {
    try {
      setData(await api.control.overview());
      setError("");
    } catch (cause) {
      setError(errorMessage(cause, "Ma’lumotlar yuklanmadi."));
    }
  }, []);

  useEffect(() => {
    void load();
    const timer = window.setInterval(() => void load(), 30000);
    return () => window.clearInterval(timer);
  }, [load]);

  const names = (data?.childNames ?? []).filter((row) =>
    row.name.toLowerCase().includes(nameQuery.trim().toLowerCase()),
  );

  return (
    <section className={styles.section}>
      {error && (
        <p className={styles.error} role="alert">
          {error}
        </p>
      )}
      <div className={styles.stats}>
        {statCards.map((card) => (
          <button
            key={card.key}
            type="button"
            className={styles.statCard}
            onClick={card.key === "pendingRequests" ? onOpenRequests : undefined}
            disabled={card.key !== "pendingRequests"}
          >
            <card.icon size={19} />
            <strong>{data ? data.counts[card.key] : "…"}</strong>
            <span>{card.label}</span>
          </button>
        ))}
      </div>
      {data && (
        <p className={styles.googleRow}>
          <ShieldCheck size={15} />
          Google ulangan: <b>{data.counts.googleLinked}</b> · ulanmagan:{" "}
          <b>{data.counts.googleNotLinked}</b> · xodimlar:{" "}
          <b>{data.counts.staff}</b>
        </p>
      )}
      <div className={styles.panel}>
        <div className={styles.panelHead}>
          <h2>Farzand ismlari</h2>
          <div className={styles.searchWrap}>
            <Search size={15} />
            <input
              type="search"
              placeholder="Ism bo‘yicha qidirish"
              aria-label="Ism bo‘yicha qidirish"
              value={nameQuery}
              onChange={(e) => setNameQuery(e.target.value)}
            />
          </div>
        </div>
        <table className={styles.table}>
          <thead>
            <tr>
              <th>Ism</th>
              <th>Soni</th>
            </tr>
          </thead>
          <tbody>
            {names.map((row) => (
              <tr key={row.name}>
                <td>{row.name}</td>
                <td>{row.count}</td>
              </tr>
            ))}
            {names.length === 0 && (
              <tr>
                <td colSpan={2} className={styles.empty}>
                  {data ? "Mos ism topilmadi." : "Yuklanmoqda…"}
                </td>
              </tr>
            )}
          </tbody>
        </table>
        {data && (
          <p className={styles.updated}>
            Yangilangan: {formatDateTime(data.generatedAt)} · har 30 soniyada
            avtomatik
            <Button
              size="sm"
              variant="quiet"
              icon={<RefreshCw size={14} />}
              onClick={() => void load()}
            >
              Yangilash
            </Button>
          </p>
        )}
      </div>
    </section>
  );
}

function ControlAudit() {
  const [entries, setEntries] = useState<ControlAuditEntry[] | null>(null);
  const [error, setError] = useState("");

  useEffect(() => {
    api.control
      .audit()
      .then((result) => setEntries(result.entries))
      .catch((cause) => setError(errorMessage(cause, "Jurnal yuklanmadi.")));
  }, []);

  return (
    <section className={styles.section}>
      {error && (
        <p className={styles.error} role="alert">
          {error}
        </p>
      )}
      <div className={styles.panel}>
        <div className={styles.panelHead}>
          <h2>Amallar jurnali</h2>
        </div>
        <table className={styles.table}>
          <thead>
            <tr>
              <th>Vaqt</th>
              <th>Kim</th>
              <th>Amal</th>
              <th>Kimga</th>
              <th>Tafsilot</th>
            </tr>
          </thead>
          <tbody>
            {(entries ?? []).map((entry) => (
              <tr key={entry.id}>
                <td>{formatDateTime(entry.createdAt)}</td>
                <td>{entry.actor ?? "admin"}</td>
                <td>
                  <code className={styles.actionCode}>{entry.action}</code>
                </td>
                <td>{entry.targetUser ?? "—"}</td>
                <td className={styles.detailCell}>
                  {JSON.stringify(entry.detail)}
                </td>
              </tr>
            ))}
            {entries?.length === 0 && (
              <tr>
                <td colSpan={5} className={styles.empty}>
                  Hozircha amallar yo‘q.
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
    </section>
  );
}

type ControlTab =
  | "dashboard"
  | "users"
  | "subscribers"
  | "requests"
  | "books"
  | "pricing"
  | "audit";

const tabs: { id: ControlTab; label: string; icon: typeof Users }[] = [
  { id: "dashboard", label: "Dashboard", icon: LayoutDashboard },
  { id: "users", label: "Foydalanuvchilar", icon: Users },
  { id: "subscribers", label: "Obunachilar", icon: CreditCard },
  { id: "requests", label: "Arizalar", icon: Inbox },
  { id: "books", label: "Kitoblar", icon: BookOpen },
  { id: "pricing", label: "To‘lovli kontent", icon: BadgeDollarSign },
  { id: "audit", label: "Jurnal", icon: FileClock },
];

export function ControlPage() {
  const { user, logout } = useProgress();
  const [tab, setTab] = useState<ControlTab>("dashboard");

  if (!user) return <ControlLogin />;

  if (!user.isStaff)
    return (
      <main className={styles.loginPage}>
        <div className={styles.loginCard}>
          <span className={styles.loginIcon}>
            <ShieldCheck size={26} />
          </span>
          <h1>Ruxsat yo‘q</h1>
          <p>Bu bo‘lim faqat xodimlar uchun.</p>
          <Button
            variant="secondary"
            full
            icon={<LogOut size={16} />}
            onClick={() => void logout().catch(() => undefined)}
          >
            Akkauntdan chiqish
          </Button>
          <Link to="/" className={styles.backLink}>
            Saytga qaytish <ArrowRight size={14} />
          </Link>
        </div>
      </main>
    );

  return (
    <main className={styles.page} id="control-main">
      <header className={styles.header}>
        <div>
          <span className={styles.eyebrow}>XODIMLAR UCHUN</span>
          <h1>Boshqaruv paneli</h1>
        </div>
        <Button
          variant="ghost"
          size="sm"
          icon={<LogOut size={15} />}
          onClick={() => void logout().catch(() => undefined)}
        >
          Chiqish
        </Button>
      </header>
      <div className={styles.tabs} role="tablist" aria-label="Bo‘limlar">
        {tabs.map((item) => (
          <button
            key={item.id}
            type="button"
            role="tab"
            aria-selected={tab === item.id}
            className={tab === item.id ? styles.tabActive : ""}
            onClick={() => setTab(item.id)}
          >
            <item.icon size={15} />
            {item.label}
          </button>
        ))}
      </div>
      {tab === "dashboard" && (
        <ControlDashboard onOpenRequests={() => setTab("requests")} />
      )}
      {tab === "users" && <ControlUsers />}
      {tab === "subscribers" && <ControlSubscribers />}
      {tab === "requests" && <ControlRequests />}
      {tab === "books" && <ControlBooks />}
      {tab === "pricing" && <ControlPricing />}
      {tab === "audit" && <ControlAudit />}
    </main>
  );
}