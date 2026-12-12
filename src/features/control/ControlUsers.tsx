import {
  useCallback,
  useEffect,
  useState,
  type FormEvent,
  type MouseEvent,
} from "react";
import { createPortal } from "react-dom";
import { adminScope } from "./adminRoot";
import {
  BookOpen,
  ChevronLeft,
  ChevronRight,
  CreditCard,
  KeyRound,
  Plus,
  Search,
  ShieldCheck,
  Trash2,
  UserRound,
  X,
} from "lucide-react";
import { Button } from "../../design-system/Button";
import {
  api,
  type ControlUserBrief,
  type ControlUserDetail,
  type PricingPlan,
} from "../../lib/api";
import { errorMessage, formatDateTime, TempPasswordBox } from "./ControlPage";
import { BookDialog, SubscriptionDialog } from "./GrantDialogs";
import styles from "./ControlPage.module.css";

const PAGE_SIZE = 30;

function CreateUserModal({
  plans,
  onClose,
  onCreated,
}: {
  plans: PricingPlan[];
  onClose: () => void;
  onCreated: () => void;
}) {
  const [phone, setPhone] = useState("");
  const [email, setEmail] = useState("");
  const [name, setName] = useState("");
  const [plan, setPlan] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [tempPassword, setTempPassword] = useState("");

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    setBusy(true);
    setError("");
    try {
      const result = await api.control.createUser({
        ...(phone.trim() ? { phone: phone.trim() } : {}),
        ...(email.trim() ? { email: email.trim() } : {}),
        ...(name.trim() ? { name: name.trim() } : {}),
        ...(plan ? { plan } : {}),
      });
      setTempPassword(result.tempPassword);
      onCreated();
    } catch (cause) {
      setError(errorMessage(cause, "Akkaunt yaratilmadi."));
    } finally {
      setBusy(false);
    }
  };

  return createPortal(
    <div className={styles.modalBackdrop} role="dialog" aria-modal="true">
      <div className={styles.modalCard}>
        <button
          type="button"
          className={styles.modalClose}
          aria-label="Yopish"
          onClick={onClose}
        >
          <X size={15} />
        </button>
        <h2>Yangi foydalanuvchi</h2>
        {tempPassword ? (
          <>
            <p className={styles.modalNote}>
              Akkaunt yaratildi{plan ? " va obuna biriktirildi" : ""}.
            </p>
            <TempPasswordBox value={tempPassword} />
            <Button full onClick={onClose}>
              Yopish
            </Button>
          </>
        ) : (
          <form className={styles.modalForm} onSubmit={(e) => void submit(e)}>
            <label htmlFor="cu-phone">Telefon</label>
            <input
              id="cu-phone"
              type="tel"
              maxLength={24}
              placeholder="+998 90 123 45 67"
              value={phone}
              onChange={(e) => setPhone(e.target.value)}
            />
            <label htmlFor="cu-email">E-mail</label>
            <input
              id="cu-email"
              type="email"
              maxLength={254}
              placeholder="ixtiyoriy, agar telefon bo‘lmasa shart"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
            />
            <p className={styles.modalNote}>
              Telefon yoki e-maildan kamida bittasi kerak.
            </p>
            <label htmlFor="cu-name">Ism</label>
            <input
              id="cu-name"
              type="text"
              maxLength={60}
              value={name}
              onChange={(e) => setName(e.target.value)}
            />
            <label htmlFor="cu-plan">Obuna (ixtiyoriy)</label>
            <select
              id="cu-plan"
              value={plan}
              onChange={(e) => setPlan(e.target.value)}
            >
              <option value="">Obunasiz</option>
              {plans
                .filter((p) => p.price > 0)
                .map((p) => (
                  <option key={p.slug} value={p.slug}>
                    {p.name}
                  </option>
                ))}
            </select>
            {error && (
              <p className={styles.error} role="alert">
                {error}
              </p>
            )}
            <Button
              type="submit"
              full
              disabled={busy || (!phone.trim() && !email.trim())}
            >
              {busy ? "Yaratilmoqda…" : "Yaratish"}
            </Button>
          </form>
        )}
      </div>
    </div>,
    // Inside the panel's token scope, never `document.body` — see adminRoot.ts.
    adminScope(),
  );
}

function UserDetail({
  userId,
  plans,
  onChanged,
}: {
  userId: string;
  plans: PricingPlan[];
  onChanged: () => void;
}) {
  const [detail, setDetail] = useState<ControlUserDetail | null>(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [tempPassword, setTempPassword] = useState("");
  const [message, setMessage] = useState("");
  const [dialog, setDialog] = useState<"subscription" | "book" | null>(null);

  const load = useCallback(async () => {
    try {
      setDetail(await api.control.user(userId));
      setError("");
    } catch (cause) {
      setError(errorMessage(cause, "Foydalanuvchi yuklanmadi."));
    }
  }, [userId]);

  useEffect(() => {
    setDetail(null);
    setTempPassword("");
    setMessage("");
    setDialog(null);
    void load();
  }, [load]);

  const revokeEntitlement = async (
    row: ControlUserDetail["entitlements"][number],
  ) => {
    if (!window.confirm(`«${row.title}» ruxsati bekor qilinsinmi?`)) return;
    setBusy(true);
    setError("");
    setMessage("");
    try {
      await api.control.revokeEntitlement(userId, row.kind, row.key);
      setMessage("Ruxsat bekor qilindi.");
      await load();
      onChanged();
    } catch (cause) {
      setError(errorMessage(cause, "Ruxsat bekor qilinmadi."));
    } finally {
      setBusy(false);
    }
  };

  const cancelSubscription = async () => {
    if (!window.confirm("Obuna bekor qilinsinmi? Oilа bepul tarifga qaytadi."))
      return;
    setBusy(true);
    setError("");
    setMessage("");
    try {
      await api.control.cancelSubscription(userId);
      setMessage("Obuna bekor qilindi.");
      await load();
      onChanged();
    } catch (cause) {
      setError(errorMessage(cause, "Obuna bekor qilinmadi."));
    } finally {
      setBusy(false);
    }
  };

  const resetPassword = async () => {
    if (
      !window.confirm(
        "Parol tiklansinmi? Foydalanuvchining barcha sessiyalari yopiladi.",
      )
    )
      return;
    setBusy(true);
    setError("");
    setMessage("");
    try {
      const result = await api.control.resetPassword(userId);
      setTempPassword(result.tempPassword);
      await load();
      onChanged();
    } catch (cause) {
      setError(errorMessage(cause, "Parol tiklanmadi."));
    } finally {
      setBusy(false);
    }
  };

  if (!detail)
    return (
      <div className={styles.panel}>
        <p className={styles.empty}>{error || "Yuklanmoqda…"}</p>
      </div>
    );

  const displayName = detail.name || detail.phone || detail.email || "";

  return (
    <div className={styles.panel}>
      <div className={styles.panelHead}>
        <h2>
          <UserRound size={17} /> {displayName}
        </h2>
        {detail.isStaff && (
          <span className={styles.badge}>
            <ShieldCheck size={13} /> Xodim
          </span>
        )}
      </div>

      <div className={`${styles.actionRow} ${styles.detailActions}`}>
        <Button
          size="sm"
          icon={<CreditCard size={14} />}
          disabled={busy}
          onClick={() => setDialog("subscription")}
        >
          Obuna berish
        </Button>
        <Button
          size="sm"
          variant="secondary"
          icon={<BookOpen size={14} />}
          disabled={busy}
          onClick={() => setDialog("book")}
        >
          Kitobni ochish
        </Button>
        {detail.subscription && (
          <Button
            size="sm"
            variant="quiet"
            disabled={busy}
            onClick={() => void cancelSubscription()}
          >
            Obunani bekor qilish
          </Button>
        )}
        <Button
          size="sm"
          variant="quiet"
          icon={<KeyRound size={14} />}
          disabled={busy}
          onClick={() => void resetPassword()}
        >
          Parolni tiklash
        </Button>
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
      {tempPassword && <TempPasswordBox value={tempPassword} />}

      <dl className={styles.detailGrid}>
        <div>
          <dt>Telefon</dt>
          <dd>{detail.phone ?? "—"}</dd>
        </div>
        <div>
          <dt>E-mail</dt>
          <dd>{detail.email ?? "—"}</dd>
        </div>
        <div>
          <dt>Google</dt>
          <dd>{detail.googleLinked ? "Ulangan" : "Ulanmagan"}</dd>
        </div>
        <div>
          <dt>Ro‘yxatdan o‘tgan</dt>
          <dd>{formatDateTime(detail.createdAt)}</dd>
        </div>
        <div>
          <dt>Oxirgi kirish</dt>
          <dd>{formatDateTime(detail.lastLoginAt)}</dd>
        </div>
        <div>
          <dt>Parol almashtirishi kerak</dt>
          <dd>{detail.mustChangePassword ? "Ha" : "Yo‘q"}</dd>
        </div>
      </dl>

      <h3 className={styles.subHead}>Farzandlar</h3>
      {detail.children.length ? (
        <table className={styles.table}>
          <thead>
            <tr>
              <th>Ism</th>
              <th>O‘qib bo‘lgan</th>
              <th>Oxirgi faollik</th>
            </tr>
          </thead>
          <tbody>
            {detail.children.map((child) => (
              <tr key={child.id}>
                <td>{child.name}</td>
                <td>{child.completedBooks}</td>
                <td>{formatDateTime(child.lastActiveAt)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      ) : (
        <p className={styles.empty}>Farzand profili yo‘q.</p>
      )}

      <h3 className={styles.subHead}>Obunalar</h3>
      {detail.subscriptions.length ? (
        <table className={styles.table}>
          <thead>
            <tr>
              <th>Tarif</th>
              <th>Manba</th>
              <th>Amal qiladi</th>
              <th>Holat</th>
            </tr>
          </thead>
          <tbody>
            {detail.subscriptions.map((sub, index) => (
              <tr key={index}>
                <td>{sub.planName}</td>
                <td>{sub.provider}</td>
                <td>{formatDateTime(sub.expiresAt)} gacha</td>
                <td>{sub.active ? "Faol" : "Tugagan"}</td>
              </tr>
            ))}
          </tbody>
        </table>
      ) : (
        <p className={styles.empty}>Obuna yo‘q.</p>
      )}

      <h3 className={styles.subHead}>Ruxsatlar</h3>
      <p className={styles.modalNote}>
        Obunasiz ham aniq kitob yoki olam ochilgan bo‘lishi mumkin. Yangi ruxsat
        «Kitobni ochish» tugmasidan beriladi.
      </p>
      {detail.entitlements.length ? (
        <div className={styles.entitlementList}>
          {detail.entitlements.map((row) => (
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
                  {row.grantedBy ?? "—"} tomonidan{" "}
                  {formatDateTime(row.createdAt)} da ·{" "}
                  {row.expiresAt
                    ? `${formatDateTime(row.expiresAt)} gacha`
                    : "doimiy"}
                  {row.active ? "" : " · muddati tugagan"}
                </span>
                {row.note && (
                  <span className={styles.entitlementMeta}>{row.note}</span>
                )}
              </div>
              <Button
                size="sm"
                variant="quiet"
                icon={<Trash2 size={14} />}
                disabled={busy}
                aria-label={`${row.title} ruxsatini bekor qilish`}
                onClick={() => void revokeEntitlement(row)}
              >
                Bekor qilish
              </Button>
            </div>
          ))}
        </div>
      ) : (
        <p className={styles.empty}>Ruxsat berilmagan.</p>
      )}

      {dialog === "subscription" && (
        <SubscriptionDialog
          userId={userId}
          userName={displayName}
          plans={plans}
          current={detail.subscription}
          onClose={() => setDialog(null)}
          onDone={() => {
            void load();
            onChanged();
          }}
        />
      )}
      {dialog === "book" && (
        <BookDialog
          userId={userId}
          userName={displayName}
          onClose={() => setDialog(null)}
          onDone={() => {
            void load();
            onChanged();
          }}
        />
      )}
    </div>
  );
}

function subscriptionBadge(subscription: ControlUserBrief["subscription"]) {
  if (!subscription) return <span className={styles.freeTag}>Bepul</span>;
  return (
    <span className={styles.badge}>
      <CreditCard size={11} /> {subscription.planName}{" "}
      <span className={styles.badgeDate}>
        · {formatDateTime(subscription.expiresAt).slice(0, 10)} gacha
      </span>
    </span>
  );
}

export function ControlUsers() {
  const [query, setQuery] = useState("");
  const [search, setSearch] = useState("");
  const [offset, setOffset] = useState(0);
  const [users, setUsers] = useState<ControlUserBrief[] | null>(null);
  const [total, setTotal] = useState(0);
  const [selected, setSelected] = useState<string | null>(null);
  const [error, setError] = useState("");
  const [plans, setPlans] = useState<PricingPlan[]>([]);
  const [showCreate, setShowCreate] = useState(false);
  const [reloadKey, setReloadKey] = useState(0);
  const [dialog, setDialog] = useState<{
    kind: "subscription" | "book";
    user: ControlUserBrief;
  } | null>(null);

  useEffect(() => {
    api
      .pricing()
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

  useEffect(() => {
    let alive = true;
    api.control
      .users(search, offset, PAGE_SIZE)
      .then((result) => {
        if (!alive) return;
        setUsers(result.users);
        setTotal(result.total);
        setError("");
      })
      .catch((cause) => {
        if (alive) setError(errorMessage(cause, "Ro‘yxat yuklanmadi."));
      });
    return () => {
      alive = false;
    };
  }, [search, offset, reloadKey]);

  const reload = () => setReloadKey((key) => key + 1);

  const stop = (event: MouseEvent) => event.stopPropagation();

  // The list reloads after every save, so the open dialog always reads the
  // current subscription from there instead of from a stale row snapshot.
  const dialogUser = dialog
    ? (users?.find((row) => row.id === dialog.user.id) ?? dialog.user)
    : null;

  return (
    <section className={styles.section}>
      <div className={styles.usersBar}>
        <div className={styles.searchWrap}>
          <Search size={15} />
          <input
            type="search"
            placeholder="Ism, telefon, e-mail yoki farzand ismi"
            aria-label="Foydalanuvchi qidirish"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
          />
        </div>
        <Button
          size="sm"
          icon={<Plus size={15} />}
          onClick={() => setShowCreate(true)}
        >
          Yangi foydalanuvchi
        </Button>
      </div>
      {error && (
        <p className={styles.error} role="alert">
          {error}
        </p>
      )}
      <div className={styles.usersLayout}>
        <div className={styles.panel}>
          <table className={`${styles.table} ${styles.usersTable}`}>
            <thead>
              <tr>
                <th>Foydalanuvchi</th>
                <th>Aloqa</th>
                <th>Obuna</th>
                <th>Farzandlar</th>
                <th>Amallar</th>
              </tr>
            </thead>
            <tbody>
              {(users ?? []).map((row) => (
                <tr
                  key={row.id}
                  className={
                    selected === row.id ? styles.rowSelected : styles.rowLink
                  }
                  onClick={() => setSelected(row.id)}
                >
                  <td>
                    {row.name || "Ismsiz"}
                    {row.isStaff && (
                      <span className={styles.badge}>
                        <ShieldCheck size={11} /> staff
                      </span>
                    )}
                    {/* a phone screen drops the Aloqa column, so the number
                        rides along under the name instead */}
                    <span className={styles.cellPhone}>
                      {row.phone ?? row.email ?? "—"}
                    </span>
                  </td>
                  <td>{row.phone ?? row.email ?? "—"}</td>
                  <td>{subscriptionBadge(row.subscription)}</td>
                  <td>{row.children.map((c) => c.name).join(", ") || "—"}</td>
                  <td onClick={stop}>
                    <div className={styles.rowActions}>
                      <Button
                        size="sm"
                        variant="secondary"
                        onClick={() =>
                          setDialog({ kind: "subscription", user: row })
                        }
                      >
                        Obuna berish
                      </Button>
                      <Button
                        size="sm"
                        variant="quiet"
                        onClick={() => setDialog({ kind: "book", user: row })}
                      >
                        Kitobni ochish
                      </Button>
                    </div>
                  </td>
                </tr>
              ))}
              {users?.length === 0 && (
                <tr>
                  <td colSpan={5} className={styles.empty}>
                    Foydalanuvchi topilmadi.
                  </td>
                </tr>
              )}
              {users === null && !error && (
                <tr>
                  <td colSpan={5} className={styles.empty}>
                    Yuklanmoqda…
                  </td>
                </tr>
              )}
            </tbody>
          </table>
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
              {total ? offset + 1 : 0}–{Math.min(offset + PAGE_SIZE, total)} /{" "}
              {total}
            </span>
            <Button
              size="sm"
              variant="quiet"
              iconRight={<ChevronRight size={15} />}
              disabled={offset + PAGE_SIZE >= total}
              onClick={() => setOffset(offset + PAGE_SIZE)}
            >
              Keyingi
            </Button>
          </div>
        </div>
        {selected && (
          <UserDetail userId={selected} plans={plans} onChanged={reload} />
        )}
      </div>
      {showCreate && (
        <CreateUserModal
          plans={plans}
          onClose={() => setShowCreate(false)}
          onCreated={reload}
        />
      )}
      {dialog && dialogUser && (
        <RowDialog
          user={dialogUser}
          kind={dialog.kind}
          plans={plans}
          onClose={() => setDialog(null)}
          onDone={reload}
        />
      )}
    </section>
  );
}

function RowDialog({
  kind,
  user,
  plans,
  onClose,
  onDone,
}: {
  kind: "subscription" | "book";
  user: ControlUserBrief;
  plans: PricingPlan[];
  onClose: () => void;
  onDone: () => void;
}) {
  const name = user.name || user.phone || user.email || "";
  if (kind === "subscription")
    return (
      <SubscriptionDialog
        userId={user.id}
        userName={name}
        plans={plans}
        current={user.subscription}
        onClose={onClose}
        onDone={onDone}
      />
    );
  return (
    <BookDialog
      userId={user.id}
      userName={name}
      onClose={onClose}
      onDone={onDone}
    />
  );
}
