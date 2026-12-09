import { useEffect, useState, type FormEvent } from "react";
import {
  BadgeDollarSign,
  BookOpen,
  Gem,
  Plus,
  Sparkles,
  X,
} from "lucide-react";
import { Button } from "../../design-system/Button";
import {
  api,
  type ControlStoryBrief,
  type PlanInput,
  type StaffPricing,
  type StaffPricingPlan,
  type StaffThemePrice,
} from "../../lib/api";
import { errorMessage, formatDateTime } from "./ControlPage";
import styles from "./ControlPage.module.css";

interface Draft {
  slug: string;
  name: string;
  price: string;
  period: string;
  maxChildren: string;
  note: string;
  features: string;
  featured: boolean;
  active: boolean;
  order: string;
}

const EMPTY_DRAFT: Draft = {
  slug: "",
  name: "",
  price: "0",
  period: "/oy",
  maxChildren: "",
  note: "",
  features: "",
  featured: false,
  active: true,
  order: "0",
};

function draftFromPlan(plan: StaffPricingPlan): Draft {
  return {
    slug: plan.slug,
    name: plan.name,
    price: String(plan.price),
    period: plan.period,
    maxChildren: plan.maxChildren === null ? "" : String(plan.maxChildren),
    note: plan.note,
    features: plan.features.join("\n"),
    featured: plan.featured,
    active: plan.active,
    order: String(plan.order),
  };
}

function toNumber(value: string, label: string): number {
  const parsed = Number(value);
  if (!Number.isInteger(parsed)) throw new Error(`${label} butun son bo‘lsin.`);
  return parsed;
}

function formatPrice(value: number) {
  return value.toString().replace(/\B(?=(\d{3})+(?!\d))/g, " ");
}

function PlanEditor({
  plan,
  periods,
  onSaved,
  onClose,
}: {
  plan: StaffPricingPlan | null;
  periods: string[];
  onSaved: () => void;
  onClose: () => void;
}) {
  const [draft, setDraft] = useState<Draft>(
    plan ? draftFromPlan(plan) : EMPTY_DRAFT,
  );
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");
  const slug = plan?.slug ?? null;

  const save = async (event: FormEvent) => {
    event.preventDefault();
    setBusy(true);
    setError("");
    setMessage("");
    try {
      const input: PlanInput = {
        name: draft.name.trim(),
        price: toNumber(draft.price, "Narx"),
        period: draft.period,
        maxChildren: draft.maxChildren.trim()
          ? toNumber(draft.maxChildren, "Farzandlar soni")
          : null,
        note: draft.note.trim(),
        features: draft.features
          .split("\n")
          .map((line) => line.trim())
          .filter(Boolean),
        featured: draft.featured,
        active: draft.active,
        order: toNumber(draft.order, "Tartib"),
      };
      if (slug) {
        await api.control.updatePlan(slug, input);
        setMessage("Tarif saqlandi.");
      } else {
        await api.control.createPlan({ ...input, slug: draft.slug.trim() });
        setMessage("Tarif yaratildi.");
      }
      onSaved();
    } catch (cause) {
      setError(errorMessage(cause, "Tarif saqlanmadi."));
    } finally {
      setBusy(false);
    }
  };

  return (
    <form className={styles.panel} onSubmit={(e) => void save(e)}>
      <div className={styles.panelHead}>
        <h2>
          <BadgeDollarSign size={17} />{" "}
          {slug ? `Tarifni tahrirlash: ${slug}` : "Yangi tarif"}
        </h2>
        <Button
          type="button"
          size="sm"
          variant="quiet"
          icon={<X size={14} />}
          onClick={onClose}
        >
          Yopish
        </Button>
      </div>

      <div className={styles.fieldGrid}>
        {!slug && (
          <label className={styles.field}>
            <span>Slug</span>
            <input
              required
              maxLength={32}
              placeholder="kichik-harf-va-chiziqcha"
              value={draft.slug}
              onChange={(e) => setDraft({ ...draft, slug: e.target.value })}
            />
          </label>
        )}
        <label className={styles.field}>
          <span>Nom</span>
          <input
            required
            maxLength={64}
            value={draft.name}
            onChange={(e) => setDraft({ ...draft, name: e.target.value })}
          />
        </label>
        <label className={styles.field}>
          <span>Narx (so‘m)</span>
          <input
            required
            type="number"
            min={0}
            max={10000000}
            step={1000}
            value={draft.price}
            onChange={(e) => setDraft({ ...draft, price: e.target.value })}
          />
        </label>
        <label className={styles.field}>
          <span>Davr</span>
          <select
            value={draft.period}
            onChange={(e) => setDraft({ ...draft, period: e.target.value })}
          >
            {(periods.length ? periods : ["/oy", "/yil"]).map((period) => (
              <option key={period} value={period}>
                {period}
              </option>
            ))}
          </select>
        </label>
        <label className={styles.field}>
          <span>Farzandlar soni</span>
          <input
            type="number"
            min={1}
            max={20}
            placeholder="bo‘sh = cheksiz"
            value={draft.maxChildren}
            onChange={(e) =>
              setDraft({ ...draft, maxChildren: e.target.value })
            }
          />
        </label>
        <label className={styles.field}>
          <span>Tartib</span>
          <input
            type="number"
            min={0}
            max={100000}
            value={draft.order}
            onChange={(e) => setDraft({ ...draft, order: e.target.value })}
          />
        </label>
        <label className={styles.field}>
          <span>Izoh</span>
          <input
            maxLength={200}
            value={draft.note}
            onChange={(e) => setDraft({ ...draft, note: e.target.value })}
          />
        </label>
      </div>

      <label className={styles.field}>
        <span>Imkoniyatlar (har satrga bittasi)</span>
        <textarea
          rows={4}
          placeholder={"Premium kitoblar va olamlar\nButun davr hisoboti"}
          value={draft.features}
          onChange={(e) => setDraft({ ...draft, features: e.target.value })}
        />
      </label>

      <div className={styles.checks}>
        <label className={styles.checkRow}>
          <input
            type="checkbox"
            checked={draft.featured}
            onChange={(e) => setDraft({ ...draft, featured: e.target.checked })}
          />
          <span>Tavsiya sifatida ko‘rsatish</span>
        </label>
        <label className={styles.checkRow}>
          <input
            type="checkbox"
            checked={draft.active}
            onChange={(e) => setDraft({ ...draft, active: e.target.checked })}
          />
          <span>Faol (do‘konda ko‘rinadi)</span>
        </label>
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
      <div className={styles.actionRow}>
        <Button type="submit" disabled={busy}>
          {busy ? "Saqlanmoqda…" : "Saqlash"}
        </Button>
        <p className={styles.rowMeta}>
          Tarifni o‘chirish yok — «Faol»ni bosib do‘kondan yashiring.
        </p>
      </div>
    </form>
  );
}

function ThemePriceRow({
  row,
  onSaved,
}: {
  row: StaffThemePrice;
  onSaved: () => void;
}) {
  const [price, setPrice] = useState(String(row.price));
  const [active, setActive] = useState(row.active);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");

  useEffect(() => {
    setPrice(String(row.price));
    setActive(row.active);
    setError("");
    setMessage("");
  }, [row.price, row.active]);

  const save = async () => {
    setBusy(true);
    setError("");
    setMessage("");
    try {
      await api.control.updateThemePrice(row.id, {
        price: toNumber(price, "Olam narxi"),
        active,
      });
      setMessage("Olam narxi saqlandi.");
      onSaved();
    } catch (cause) {
      setError(errorMessage(cause, "Olam narxi saqlanmadi."));
    } finally {
      setBusy(false);
    }
  };

  return (
    <tr>
      <td>
        {row.name}
        <span className={styles.rowMeta}>{row.id}</span>
      </td>
      <td>
        <input
          className={styles.inlineInput}
          type="number"
          min={0}
          max={10000000}
          step={500}
          aria-label={`${row.name} narxi (so‘m)`}
          value={price}
          onChange={(e) => setPrice(e.target.value)}
        />
      </td>
      <td>
        <label className={styles.checkRow}>
          <input
            type="checkbox"
            aria-label={`${row.name} sotilsin`}
            checked={active}
            onChange={(e) => setActive(e.target.checked)}
          />
          <span>{active ? "Sotiladi" : "Yashirin"}</span>
        </label>
      </td>
      <td>
        <Button
          size="sm"
          variant="quiet"
          disabled={busy}
          onClick={() => void save()}
        >
          Saqlash
        </Button>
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
      </td>
    </tr>
  );
}

/** One row of the priced-book table: saves through the story endpoint. */
function BookPriceRow({
  book,
  onSaved,
}: {
  book: ControlStoryBrief;
  onSaved: () => void;
}) {
  const [price, setPrice] = useState(String(book.price));
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");

  useEffect(() => {
    setPrice(String(book.price));
    setError("");
    setMessage("");
  }, [book.price]);

  const save = async () => {
    setBusy(true);
    setError("");
    setMessage("");
    try {
      await api.control.updateStory(book.id, {
        price: toNumber(price, "Narx"),
      });
      setMessage("Kitob narxi saqlandi.");
      onSaved();
    } catch (cause) {
      setError(errorMessage(cause, "Kitob narxi saqlanmadi."));
    } finally {
      setBusy(false);
    }
  };

  return (
    <tr>
      <td>
        {book.title}
        {book.premium && <span className={styles.badge}>Premium</span>}
        <span className={styles.rowMeta}>{book.slug}</span>
      </td>
      <td>
        <input
          className={styles.inlineInput}
          type="number"
          min={0}
          max={10000000}
          step={500}
          aria-label={`${book.title} narxi (so‘m)`}
          value={price}
          onChange={(e) => setPrice(e.target.value)}
        />
      </td>
      <td>
        <Button
          size="sm"
          variant="quiet"
          disabled={busy}
          onClick={() => void save()}
        >
          Saqlash
        </Button>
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
      </td>
    </tr>
  );
}

export function ControlPricing() {
  const [data, setData] = useState<StaffPricing | null>(null);
  const [books, setBooks] = useState<ControlStoryBrief[] | null>(null);
  const [error, setError] = useState("");
  const [editing, setEditing] = useState<string | null>(null);
  const [creating, setCreating] = useState(false);
  const [reloadKey, setReloadKey] = useState(0);
  const [savedAt, setSavedAt] = useState<string | null>(null);

  useEffect(() => {
    let alive = true;
    api.control
      .pricing()
      .then((result) => {
        if (!alive) return;
        setData(result);
        setError("");
      })
      .catch((cause) => {
        if (alive) setError(errorMessage(cause, "Narxlar yuklanmadi."));
      });
    // Book prices live on the book itself, so the panel reads them through the
    // story list and writes them back with the same PATCH the Kitoblar tab uses.
    api.control
      .stories()
      .then((result) => {
        if (alive)
          setBooks(
            result.stories.filter(
              (story) => !story.archived && (story.premium || story.price > 0),
            ),
          );
      })
      .catch(() => {
        if (alive) setBooks([]);
      });
    return () => {
      alive = false;
    };
  }, [reloadKey]);

  const reload = () => {
    setSavedAt(new Date().toISOString());
    setReloadKey((key) => key + 1);
  };
  const plans = data?.plans ?? [];
  const themes = data?.themes ?? [];
  const periods = data?.periods ?? [];

  return (
    <section className={styles.section}>
      {error && (
        <p className={styles.error} role="alert">
          {error}
        </p>
      )}
      <div className={styles.usersLayout}>
        <div className={styles.panel}>
          <div className={styles.panelHead}>
            <h2>
              <Sparkles size={17} /> Obuna tariflari
            </h2>
            <Button
              size="sm"
              icon={<Plus size={15} />}
              onClick={() => {
                setCreating(true);
                setEditing(null);
              }}
            >
              Yangi tarif
            </Button>
          </div>
          <table className={styles.table}>
            <thead>
              <tr>
                <th>Tarif</th>
                <th>Narx</th>
                <th>Farzand</th>
                <th>Holat</th>
                <th></th>
              </tr>
            </thead>
            <tbody>
              {plans.map((plan) => (
                <tr
                  key={plan.slug}
                  className={
                    editing === plan.slug ? styles.rowSelected : styles.rowLink
                  }
                >
                  <td>
                    {plan.name}
                    {plan.featured && (
                      <span className={styles.badge}>Tavsiya</span>
                    )}
                    <span className={styles.rowMeta}>{plan.slug}</span>
                  </td>
                  <td>
                    {plan.price
                      ? `${formatPrice(plan.price)} so‘m${plan.period}`
                      : "Bepul"}
                  </td>
                  <td>
                    {plan.maxChildren === null
                      ? "Cheksiz"
                      : `${plan.maxChildren} farzand`}
                  </td>
                  <td>{plan.active ? "Do‘konda" : "Yashirin"}</td>
                  <td>
                    <Button
                      size="sm"
                      variant="quiet"
                      onClick={() => {
                        setEditing(plan.slug);
                        setCreating(false);
                      }}
                    >
                      Tahrirlash
                    </Button>
                  </td>
                </tr>
              ))}
              {plans.length === 0 && data && (
                <tr>
                  <td colSpan={5} className={styles.empty}>
                    Tariflar yo‘q.
                  </td>
                </tr>
              )}
              {!data && !error && (
                <tr>
                  <td colSpan={5} className={styles.empty}>
                    Yuklanmoqda…
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>

        {(creating || editing) && (
          <PlanEditor
            key={editing ?? "new"}
            plan={plans.find((plan) => plan.slug === editing) ?? null}
            periods={periods}
            onSaved={reload}
            onClose={() => {
              setCreating(false);
              setEditing(null);
            }}
          />
        )}
      </div>

      <div className={styles.panel}>
        <div className={styles.panelHead}>
          <h2>
            <Gem size={17} /> Olam narxlari
          </h2>
        </div>
        <table className={styles.table}>
          <thead>
            <tr>
              <th>Olam</th>
              <th>Narx (so‘m)</th>
              <th>Holat</th>
              <th></th>
            </tr>
          </thead>
          <tbody>
            {themes.map((row) => (
              <ThemePriceRow key={row.id} row={row} onSaved={reload} />
            ))}
            {themes.length === 0 && data && (
              <tr>
                <td colSpan={4} className={styles.empty}>
                  Olam narxlari hali sozlanmagan.
                </td>
              </tr>
            )}
          </tbody>
        </table>
        <p className={styles.updated}>
          Narxni o‘zgartirsangiz do‘kon va kartochkalar darhol yangilanadi —
          saytni qayta yig‘ish shart emas.
          {savedAt && ` Oxirgi yangilanish: ${formatDateTime(savedAt)}`}
        </p>
      </div>

      <div className={styles.panel}>
        <div className={styles.panelHead}>
          <h2>
            <BookOpen size={17} /> Kitob narxlari
          </h2>
        </div>
        <table className={styles.table}>
          <thead>
            <tr>
              <th>Kitob</th>
              <th>Narx (so‘m)</th>
              <th></th>
            </tr>
          </thead>
          <tbody>
            {(books ?? []).map((book) => (
              <BookPriceRow key={book.id} book={book} onSaved={reload} />
            ))}
            {books?.length === 0 && (
              <tr>
                <td colSpan={3} className={styles.empty}>
                  Premium yoki narxli kitob yo‘q.
                </td>
              </tr>
            )}
            {books === null && !error && (
              <tr>
                <td colSpan={3} className={styles.empty}>
                  Yuklanmoqda…
                </td>
              </tr>
            )}
          </tbody>
        </table>
        <p className={styles.updated}>
          0 = alohida sotilmaydi; premium kitob obunaga ochiladi. Matn, muqova
          va boshqa maydonlar «Kitoblar» bo‘limida tahrirlanadi.
        </p>
      </div>
    </section>
  );
}
