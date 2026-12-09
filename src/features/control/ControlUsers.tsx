import {
  useCallback,
  useEffect,
  useState,
  type FormEvent,
} from "react";
import { createPortal } from "react-dom";
import {
  ChevronLeft,
  ChevronRight,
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
  type Entitlement,
  type EntitlementOptions,
  type PricingPlan,
} from "../../lib/api";
import {
  errorMessage,
  formatDateTime,
  TempPasswordBox,
} from "./ControlPage";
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
    document.body,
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
  const [grantPlan, setGrantPlan] = useState("");
  const [grantDays, setGrantDays] = useState("");
  const [tempPassword, setTempPassword] = useState("");
  const [message, setMessage] = useState("");
  const [options, setOptions] = useState<EntitlementOptions | null>(null);
  const [grantKind, setGrantKind] = useState<"story" | "theme">("story");
  const [grantKey, setGrantKey] = useState("");
  const [grantDuration, setGrantDuration] = useState("30");
  const [grantNote, setGrantNote] = useState("");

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
    setGrantPlan("");
    setGrantDays("");
    setGrantKind("story");
    setGrantKey("");
    setGrantDuration("30");
    setGrantNote("");
    void load();
  }, [load]);

  useEffect(() => {
    let alive = true;
    api.control
      .entitlementOptions()
      .then((result) => {
        if (alive) setOptions(result);
      })
      .catch(() => undefined);
    return () => {
      alive = false;
    };
  }, []);

  const grant = async () => {
    if (!grantPlan) return;
    setBusy(true);
    setError("");
    setMessage("");
    try {
      const days = grantDays ? Number(grantDays) : undefined;
      await api.control.grantSubscription(userId, grantPlan, days);
      setMessage("Obuna biriktirildi.");
      setGrantDays("");
      await load();
      onChanged();
    } catch (cause) {
      setError(errorMessage(cause, "Obuna biriktirilmadi."));
    } finally {
      setBusy(false);
    }
  };

  const grantEntitlement = async () => {
    if (!grantKey) return;
    setBusy(true);
    setError("");
    setMessage("");
    try {
      await api.control.grantEntitlement(userId, {
        kind: grantKind,
        key: grantKey,
        days: grantDuration === "permanent" ? null : Number(grantDuration),
        ...(grantNote.trim() ? { note: grantNote.trim() } : {}),
      });
      setMessage("Ruxsat berildi.");
      setGrantNote("");
      await load();
      onChanged();
    } catch (cause) {
      setError(errorMessage(cause, "Ruxsat berilmadi."));
    } finally {
      setBusy(false);
    }
  };

  const revokeEntitlement = async (row: Entitlement) => {
    if (
      !window.confirm(`«${row.title}» ruxsati bekor qilinsinmi?`)
    )
      return;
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
        <p className={styles.empty}>
          {error || "Yuklanmoqda…"}
        </p>
      </div>
    );

  return (
    <div className={styles.panel}>
      <div className={styles.panelHead}>
        <h2>
          <UserRound size={17} /> {detail.name || detail.phone || detail.email}
        </h2>
        {detail.isStaff && (
          <span className={styles.badge}>
            <ShieldCheck size={13} /> Xodim
          </span>
        )}
      </div>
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
        Obunasiz ham aniq kitob yoki olamni shu oilaga ochish mumkin.
      </p>
      <div className={styles.grantForm}>
        <label className={styles.field}>
          <span>Turi</span>
          <select
            aria-label="Ruxsat turi"
            value={grantKind}
            onChange={(e) => {
              setGrantKind(e.target.value as "story" | "theme");
              setGrantKey("");
            }}
          >
            <option value="story">Kitob</option>
            <option value="theme">Olam</option>
          </select>
        </label>
        <label className={styles.field}>
          <span>{grantKind === "story" ? "Kitob" : "Olam"}</span>
          <select
            aria-label="Ruxsat obyekti"
            value={grantKey}
            onChange={(e) => setGrantKey(e.target.value)}
          >
            <option value="">Tanlang</option>
            {grantKind === "story"
              ? (options?.stories ?? []).map((item) => (
                  <option key={item.id} value={item.id}>
                    {item.title}
                  </option>
                ))
              : (options?.themes ?? []).map((item) => (
                  <option key={item.id} value={item.id}>
                    {item.name}
                  </option>
                ))}
          </select>
        </label>
        <label className={styles.field}>
          <span>Muddat</span>
          <select
            aria-label="Muddat"
            value={grantDuration}
            onChange={(e) => setGrantDuration(e.target.value)}
          >
            <option value="30">30 kun</option>
            <option value="90">90 kun</option>
            <option value="permanent">Doimiy</option>
          </select>
        </label>
        <label className={styles.field}>
          <span>Izoh</span>
          <input
            type="text"
            maxLength={200}
            aria-label="Ruxsat izohi"
            placeholder="ixtiyoriy"
            value={grantNote}
            onChange={(e) => setGrantNote(e.target.value)}
          />
        </label>
        <Button
          size="sm"
          disabled={busy || !grantKey}
          onClick={() => void grantEntitlement()}
        >
          Ruxsat berish
        </Button>
      </div>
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

      <h3 className={styles.subHead}>Amallar</h3>
      <div className={styles.actionRow}>
        <select
          aria-label="Tarif"
          value={grantPlan}
          onChange={(e) => setGrantPlan(e.target.value)}
        >
          <option value="">Tarifni tanlang</option>
          {plans
            .filter((p) => p.price > 0)
            .map((p) => (
              <option key={p.slug} value={p.slug}>
                {p.name}
              </option>
            ))}
        </select>
        <input
          type="number"
          min={1}
          max={3650}
          placeholder="Kun (standart)"
          aria-label="Kunlar"
          value={grantDays}
          onChange={(e) => setGrantDays(e.target.value)}
        />
        <Button
          size="sm"
          disabled={busy || !grantPlan}
          onClick={() => void grant()}
        >
          Obuna biriktirish
        </Button>
        <Button
          size="sm"
          variant="secondary"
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
    </div>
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
          <table className={styles.table}>
            <thead>
              <tr>
                <th>Foydalanuvchi</th>
                <th>Aloqa</th>
                <th>Obuna</th>
                <th>Farzandlar</th>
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
                  </td>
                  <td>{row.phone ?? row.email ?? "—"}</td>
                  <td>{row.subscription?.planName ?? "Bepul"}</td>
                  <td>{row.children.map((c) => c.name).join(", ") || "—"}</td>
                </tr>
              ))}
              {users?.length === 0 && (
                <tr>
                  <td colSpan={4} className={styles.empty}>
                    Foydalanuvchi topilmadi.
                  </td>
                </tr>
              )}
              {users === null && !error && (
                <tr>
                  <td colSpan={4} className={styles.empty}>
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
    </section>
  );
}