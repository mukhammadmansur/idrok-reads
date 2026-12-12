import { useCallback, useEffect, useState, type FormEvent } from "react";
import { Link } from "react-router-dom";
import {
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
  ApiError,
  type ControlAuditEntry,
  type ControlOverview,
  type StaffAccount,
} from "../../lib/api";
import { ControlUsers } from "./ControlUsers";
import { ControlSubscribers } from "./ControlSubscribers";
import { ControlRequests } from "./ControlRequests";
import { ControlBooks } from "./ControlBooks";
import { ControlPricing } from "./ControlPricing";
import {
  GROUP_NAMES,
  auditGroup,
  auditTargetLabel,
  describeAudit,
  formatAuditDate,
  rawAuditDetail,
  type AuditGroup,
  type AuditNames,
} from "./auditSummary";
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
        Foydalanuvchiga xavfsiz kanal orqali yetkazing. Birinchi kirishda
        parolni almashtirish so‘raladi.
      </p>
    </div>
  );
}

/**
 * The panel's own sign-in.
 *
 * It talks to `/api/control/login`, which issues the panel-only cookie; the
 * family app's `wbooks_session` is never read or written here. So a staff
 * sign-in cannot switch the child profile, and a wrong password is answered in
 * this form instead of bouncing the visitor to `/account/login`.
 */
function ControlLogin({
  onSignIn,
}: {
  onSignIn: (staff: StaffAccount) => void;
}) {
  const [identifier, setIdentifier] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    if (busy) return;
    setBusy(true);
    setError("");
    try {
      const result = await api.staff.login(identifier, password);
      setPassword("");
      onSignIn(result.staff);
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
            aria-label={
              showPassword ? "Parolni yashirish" : "Parolni ko‘rsatish"
            }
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

/**
 * Accounts minted by `create_staff` carry a one-time password. The app's
 * `ForcePasswordChange` screen cannot serve the panel — it belongs to the
 * family session — so the panel asks for a replacement itself.
 */
function StaffPasswordStep({
  staff,
  onDone,
}: {
  staff: StaffAccount;
  onDone: (staff: StaffAccount) => void;
}) {
  const [password, setPassword] = useState("");
  const [repeat, setRepeat] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    if (busy) return;
    if (password.length < 12 || password.length > 128) {
      setError("Parol 12–128 belgidan iborat bo‘lsin.");
      return;
    }
    if (password !== repeat) {
      setError("Parollar mos kelmadi.");
      return;
    }
    setBusy(true);
    setError("");
    try {
      const result = await api.staff.changePassword(password);
      setPassword("");
      setRepeat("");
      onDone(result.staff);
    } catch (cause) {
      setError(errorMessage(cause, "Parol o‘zgartirilmadi."));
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
        <h1>Parolni yangilash</h1>
        <p>
          {staff.name || staff.phone || staff.email || "Xodim"} — vaqtinchalik
          parolning o‘rniga yangisini kiriting.
        </p>
        <label htmlFor="staff-new-password">Yangi parol</label>
        <input
          id="staff-new-password"
          type="password"
          autoComplete="new-password"
          required
          value={password}
          onChange={(e) => setPassword(e.target.value)}
        />
        <label htmlFor="staff-repeat-password">Parolni takrorlang</label>
        <input
          id="staff-repeat-password"
          type="password"
          autoComplete="new-password"
          required
          value={repeat}
          onChange={(e) => setRepeat(e.target.value)}
        />
        {error && (
          <p className={styles.error} role="alert">
            {error}
          </p>
        )}
        <Button type="submit" size="lg" full disabled={busy}>
          {busy ? "Kutilmoqda…" : "Saqlash"}
        </Button>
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
            onClick={
              card.key === "pendingRequests" ? onOpenRequests : undefined
            }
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
  const [names, setNames] = useState<AuditNames>({});
  const [group, setGroup] = useState<"all" | AuditGroup>("all");
  const [since, setSince] = useState("");
  const [openId, setOpenId] = useState<number | null>(null);

  // Slugs come back as names, straight from the same staff lists the panels
  // edit, so a renamed or archived book still reads correctly in old rows.
  useEffect(() => {
    let alive = true;
    Promise.all([
      api.control.pricing().catch(() => null),
      api.control.stories().catch(() => null),
    ]).then(([pricing, stories]) => {
      if (!alive) return;
      const plans: Record<string, string> = {};
      const items: Record<string, string> = {};
      for (const plan of pricing?.plans ?? []) plans[plan.slug] = plan.name;
      for (const theme of pricing?.themes ?? []) items[theme.id] = theme.name;
      for (const story of stories?.stories ?? []) {
        items[story.id] = story.title;
        if (story.slug) items[story.slug] = story.title;
      }
      setNames({ plans, items });
    });
    return () => {
      alive = false;
    };
  }, []);

  useEffect(() => {
    api.control
      .audit()
      .then((result) => setEntries(result.entries))
      .catch((cause) => setError(errorMessage(cause, "Jurnal yuklanmadi.")));
  }, []);

  const rows = (entries ?? []).filter((entry) => {
    if (group !== "all" && auditGroup(entry.action) !== group) return false;
    if (
      since &&
      new Date(entry.createdAt).getTime() <
        new Date(`${since}T00:00:00`).getTime()
    )
      return false;
    return true;
  });
  const groups = Array.from(
    new Set((entries ?? []).map((entry) => auditGroup(entry.action))),
  );

  return (
    <section className={styles.section}>
      <div className={styles.auditFilters}>
        <div className={styles.filterRow} role="group" aria-label="Jurnal turi">
          <button
            type="button"
            className={group === "all" ? styles.filterActive : ""}
            aria-pressed={group === "all"}
            onClick={() => setGroup("all")}
          >
            Hammasi{entries ? ` (${entries.length})` : ""}
          </button>
          {groups.map((value) => (
            <button
              key={value}
              type="button"
              className={group === value ? styles.filterActive : ""}
              aria-pressed={group === value}
              onClick={() => setGroup(value)}
            >
              {GROUP_NAMES[value]}
            </button>
          ))}
        </div>
        <label className={styles.dateFilter}>
          <span>Sana</span>
          <input
            type="date"
            value={since}
            onChange={(event) => setSince(event.target.value)}
          />
        </label>
      </div>
      {error && (
        <p className={styles.error} role="alert">
          {error}
        </p>
      )}
      <div className={styles.panel}>
        <div className={styles.panelHead}>
          <h2>Amallar jurnali</h2>
          <p className={styles.panelNote}>
            Oxirgi 100 ta xodim amali. Har qatorni ochib «Batafsil»ni ko‘rish
            mumkin.
          </p>
        </div>
        {!entries && !error ? (
          <p className={styles.empty}>Yuklanmoqda…</p>
        ) : rows.length === 0 ? (
          <p className={styles.empty}>
            {entries?.length
              ? "Bu shartga mos yozuv yo‘q."
              : "Hozircha amallar yo‘q."}
          </p>
        ) : (
          <table className={`${styles.table} ${styles.auditTable}`}>
            <thead>
              <tr>
                <th>Vaqt</th>
                <th>Kim</th>
                <th>Turi</th>
                <th>Kimga</th>
                <th>Nima bo‘ldi</th>
                <th aria-label="Batafsil" />
              </tr>
            </thead>
            <tbody>
              {rows.map((entry) => (
                <FragmentRow
                  key={entry.id}
                  entry={entry}
                  names={names}
                  open={openId === entry.id}
                  onToggle={() =>
                    setOpenId(openId === entry.id ? null : entry.id)
                  }
                />
              ))}
            </tbody>
          </table>
        )}
      </div>
    </section>
  );
}

/** One journal row plus its collapsed raw payload. */
function FragmentRow({
  entry,
  names,
  open,
  onToggle,
}: {
  entry: ControlAuditEntry;
  names: AuditNames;
  open: boolean;
  onToggle: () => void;
}) {
  const who = auditTargetLabel(entry);
  return (
    <>
      <tr>
        <td className={styles.nowrap}>{formatAuditDate(entry.createdAt)}</td>
        <td className={styles.whoCell}>{entry.actor ?? "admin"}</td>
        <td>
          <span
            className={`${styles.actionChip} ${styles[`group_${auditGroup(entry.action)}`] ?? ""}`}
          >
            {GROUP_NAMES[auditGroup(entry.action)]}
          </span>
        </td>
        <td className={styles.whoCell}>{who ?? "—"}</td>
        <td className={styles.summaryCell}>{describeAudit(entry, names)}</td>
        <td>
          <button
            type="button"
            className={styles.detailToggle}
            aria-expanded={open}
            aria-controls={`audit-detail-${entry.id}`}
            onClick={onToggle}
          >
            {open ? "Yopish" : "Batafsil"}
          </button>
        </td>
      </tr>
      {open && (
        <tr className={styles.rawRow} id={`audit-detail-${entry.id}`}>
          <td colSpan={6}>
            <p className={styles.rawMeta}>
              Kod: <code>{entry.action}</code>
            </p>
            <pre className={styles.rawJson}>{rawAuditDetail(entry.detail)}</pre>
          </td>
        </tr>
      )}
    </>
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
  const [staff, setStaff] = useState<StaffAccount | null>(null);
  const [gate, setGate] = useState<"checking" | "ready" | "offline">(
    "checking",
  );
  const [tab, setTab] = useState<ControlTab>("dashboard");

  // Ask the panel endpoint who we are — never the app's `/api/me`. An expired
  // panel cookie (12 hours) simply returns to the form below; the family
  // session is untouched either way.
  const check = useCallback(() => {
    setGate("checking");
    api.staff
      .session()
      .then((result) => {
        setStaff(result.staff);
        setGate("ready");
      })
      .catch((cause) => {
        setStaff(null);
        // 401 = no panel cookie, 403 = a panel cookie whose account stopped
        // being staff. Both mean "show the form"; anything else is the network.
        const signedOut =
          cause instanceof ApiError &&
          (cause.status === 401 || cause.status === 403);
        setGate(signedOut ? "ready" : "offline");
      });
  }, []);

  useEffect(() => {
    check();
  }, [check]);

  const signOut = async () => {
    try {
      await api.staff.logout();
    } finally {
      setStaff(null);
      setTab("dashboard");
    }
  };

  if (gate === "checking")
    return (
      <main className={styles.loginPage}>
        <p className={styles.panelNote} role="status">
          Tekshirilmoqda…
        </p>
      </main>
    );

  if (gate === "offline")
    return (
      <main className={styles.loginPage}>
        <div className={styles.loginCard}>
          <span className={styles.loginIcon}>
            <ShieldCheck size={26} />
          </span>
          <h1>Serverga ulanilmadi</h1>
          <p>Boshqaruv paneliga kirib bo‘lmadi. Yana urinib ko‘ring.</p>
          <Button
            variant="secondary"
            full
            icon={<RefreshCw size={16} />}
            onClick={check}
          >
            Qayta urinish
          </Button>
        </div>
      </main>
    );

  if (!staff) return <ControlLogin onSignIn={setStaff} />;

  if (staff.mustChangePassword)
    return <StaffPasswordStep staff={staff} onDone={setStaff} />;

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
          onClick={() => void signOut()}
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
