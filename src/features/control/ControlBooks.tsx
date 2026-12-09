import { useEffect, useMemo, useState, type FormEvent } from "react";
import {
  Archive,
  ArchiveRestore,
  BookOpen,
  Plus,
  Search,
  Trash2,
  X,
} from "lucide-react";
import { Button } from "../../design-system/Button";
import {
  api,
  type ControlStoryBrief,
  type ControlStoryDetail,
  type StoryInput,
} from "../../lib/api";
import { errorMessage, formatDateTime } from "./ControlPage";
import styles from "./ControlPage.module.css";

interface Draft {
  title: string;
  slug: string;
  subtitle: string;
  author: string;
  category: string;
  ageMin: string;
  ageMax: string;
  minutes: string;
  description: string;
  cover: string;
  reward: string;
  premium: boolean;
  price: string;
  order: string;
  status: "published" | "draft";
  content: string;
}

const EMPTY_DRAFT: Draft = {
  title: "",
  slug: "",
  subtitle: "",
  author: "",
  category: "",
  ageMin: "3",
  ageMax: "10",
  minutes: "5",
  description: "",
  cover: "",
  reward: "",
  premium: false,
  price: "0",
  order: "0",
  status: "draft",
  content: '{\n  "pages": [],\n  "quiz": []\n}',
};

function draftFromStory(story: ControlStoryDetail): Draft {
  return {
    title: story.title,
    slug: story.slug,
    subtitle: story.subtitle,
    author: story.author,
    category: story.category,
    ageMin: String(story.age[0]),
    ageMax: String(story.age[1]),
    minutes: String(story.minutes),
    description: story.description,
    cover: story.cover,
    reward: story.reward,
    premium: story.premium,
    price: String(story.price),
    order: String(story.order),
    status: story.status,
    content: JSON.stringify(
      { pages: story.pages, quiz: story.quiz },
      null,
      2,
    ),
  };
}

function toNumber(value: string, label: string): number {
  const parsed = Number(value);
  if (!Number.isInteger(parsed)) throw new Error(`${label} butun son bo‘lsin.`);
  return parsed;
}

function parseContent(raw: string): Pick<StoryInput, "pages" | "quiz"> {
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw || "{}");
  } catch {
    throw new Error("Sahifalar JSON formati noto‘g‘ri.");
  }
  if (!parsed || typeof parsed !== "object")
    throw new Error("Sahifalar JSON formati noto‘g‘ri.");
  const { pages, quiz } = parsed as { pages?: unknown; quiz?: unknown };
  if (pages !== undefined && !Array.isArray(pages))
    throw new Error("«pages» ro‘yxat bo‘lsin.");
  if (quiz !== undefined && !Array.isArray(quiz))
    throw new Error("«quiz» ro‘yxat bo‘lsin.");
  return {
    ...(pages ? { pages: pages as StoryInput["pages"] } : {}),
    ...(quiz ? { quiz: quiz as StoryInput["quiz"] } : {}),
  };
}

function StoryEditor({
  storyId,
  covers,
  onSaved,
  onDeleted,
  onClose,
}: {
  storyId: string | null;
  covers: string[];
  onSaved: () => void;
  onDeleted: () => void;
  onClose: () => void;
}) {
  const [story, setStory] = useState<ControlStoryDetail | null>(null);
  const [draft, setDraft] = useState<Draft>(EMPTY_DRAFT);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");

  useEffect(() => {
    let alive = true;
    setError("");
    setMessage("");
    if (!storyId) {
      setStory(null);
      setDraft(EMPTY_DRAFT);
      return;
    }
    api.control
      .story(storyId)
      .then((result) => {
        if (!alive) return;
        setStory(result);
        setDraft(draftFromStory(result));
      })
      .catch((cause) => {
        if (alive) setError(errorMessage(cause, "Kitob yuklanmadi."));
      });
    return () => {
      alive = false;
    };
  }, [storyId]);

  const save = async (event: FormEvent) => {
    event.preventDefault();
    setBusy(true);
    setError("");
    setMessage("");
    try {
      const input: StoryInput = {
        title: draft.title.trim(),
        slug: draft.slug.trim(),
        subtitle: draft.subtitle,
        author: draft.author,
        category: draft.category,
        age: [
          toNumber(draft.ageMin, "Minimal yosh"),
          toNumber(draft.ageMax, "Maksimal yosh"),
        ],
        minutes: toNumber(draft.minutes, "O‘qish vaqti"),
        description: draft.description,
        cover: draft.cover.trim(),
        reward: draft.reward,
        premium: draft.premium,
        price: toNumber(draft.price, "Narx"),
        order: toNumber(draft.order, "Tartib"),
        status: draft.status,
        ...parseContent(draft.content),
      };
      const saved = storyId
        ? await api.control.updateStory(storyId, input)
        : await api.control.createStory(input);
      setStory(saved);
      setDraft(draftFromStory(saved));
      setMessage(storyId ? "Kitob saqlandi." : "Kitob yaratildi.");
      onSaved();
    } catch (cause) {
      setError(errorMessage(cause, "Kitob saqlanmadi."));
    } finally {
      setBusy(false);
    }
  };

  const toggleArchive = async () => {
    if (!story) return;
    setBusy(true);
    setError("");
    setMessage("");
    try {
      const saved = await api.control.updateStory(story.id, {
        archived: !story.archived,
      });
      setStory(saved);
      setDraft(draftFromStory(saved));
      setMessage(saved.archived ? "Kitob arxivlandi." : "Kitob arxivdan chiqarildi.");
      onSaved();
    } catch (cause) {
      setError(errorMessage(cause, "Arxivlash amalga oshmadi."));
    } finally {
      setBusy(false);
    }
  };

  const remove = async () => {
    if (!story) return;
    if (
      !window.confirm(
        `«${story.title}» butunlay o‘chirilsinmi? Bu amalni qaytarib bo‘lmaydi.`,
      )
    )
      return;
    setBusy(true);
    setError("");
    try {
      await api.control.deleteStory(story.id);
      onDeleted();
    } catch (cause) {
      setError(errorMessage(cause, "Kitob o‘chirilmadi."));
      setBusy(false);
    }
  };

  return (
    <form className={styles.panel} onSubmit={(e) => void save(e)}>
      <div className={styles.panelHead}>
        <h2>
          <BookOpen size={17} /> {storyId ? "Kitobni tahrirlash" : "Yangi kitob"}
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
        <label className={styles.field}>
          <span>Nom</span>
          <input
            required
            maxLength={120}
            value={draft.title}
            onChange={(e) => setDraft({ ...draft, title: e.target.value })}
          />
        </label>
        <label className={styles.field}>
          <span>Slug</span>
          <input
            required
            maxLength={64}
            placeholder="kichik-harf-va-chiziqcha"
            value={draft.slug}
            onChange={(e) => setDraft({ ...draft, slug: e.target.value })}
          />
        </label>
        <label className={styles.field}>
          <span>Muallif</span>
          <input
            maxLength={120}
            value={draft.author}
            onChange={(e) => setDraft({ ...draft, author: e.target.value })}
          />
        </label>
        <label className={styles.field}>
          <span>Kategoriya</span>
          <input
            maxLength={64}
            value={draft.category}
            onChange={(e) => setDraft({ ...draft, category: e.target.value })}
          />
        </label>
        <label className={styles.field}>
          <span>Minimal yosh</span>
          <input
            type="number"
            min={0}
            max={18}
            value={draft.ageMin}
            onChange={(e) => setDraft({ ...draft, ageMin: e.target.value })}
          />
        </label>
        <label className={styles.field}>
          <span>Maksimal yosh</span>
          <input
            type="number"
            min={0}
            max={18}
            value={draft.ageMax}
            onChange={(e) => setDraft({ ...draft, ageMax: e.target.value })}
          />
        </label>
        <label className={styles.field}>
          <span>O‘qish vaqti (daqika)</span>
          <input
            type="number"
            min={1}
            max={120}
            value={draft.minutes}
            onChange={(e) => setDraft({ ...draft, minutes: e.target.value })}
          />
        </label>
        <label className={styles.field}>
          <span>Narx (so‘m)</span>
          <input
            type="number"
            min={0}
            max={10000000}
            value={draft.price}
            onChange={(e) => setDraft({ ...draft, price: e.target.value })}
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
          <span>Nashr holati</span>
          <select
            value={draft.status}
            onChange={(e) =>
              setDraft({
                ...draft,
                status: e.target.value as Draft["status"],
              })
            }
          >
            <option value="draft">Qoralama</option>
            <option value="published">Nashrda</option>
          </select>
        </label>
        <label className={styles.field}>
          <span>Qisqa nom</span>
          <input
            maxLength={200}
            value={draft.subtitle}
            onChange={(e) => setDraft({ ...draft, subtitle: e.target.value })}
          />
        </label>
        <label className={styles.field}>
          <span>Mukofot</span>
          <input
            maxLength={120}
            value={draft.reward}
            onChange={(e) => setDraft({ ...draft, reward: e.target.value })}
          />
        </label>
      </div>

      <label className={styles.field}>
        <span>Muqova (URL yoki mavjud rasm)</span>
        <input
          list="control-cover-options"
          maxLength={500}
          placeholder="/art/worlds/cover-....webp"
          value={draft.cover}
          onChange={(e) => setDraft({ ...draft, cover: e.target.value })}
        />
      </label>
      <datalist id="control-cover-options">
        {covers.map((cover) => (
          <option key={cover} value={cover} />
        ))}
      </datalist>

      <label className={styles.field}>
        <span>Tavsif</span>
        <textarea
          rows={3}
          maxLength={4000}
          value={draft.description}
          onChange={(e) => setDraft({ ...draft, description: e.target.value })}
        />
      </label>

      <label className={styles.checkRow}>
        <input
          type="checkbox"
          checked={draft.premium}
          onChange={(e) => setDraft({ ...draft, premium: e.target.checked })}
        />
        <span>Premium kitob (obuna yoki alohida ruxsat kerak)</span>
      </label>

      <label className={styles.field}>
        <span>Sahifalar va savollar (JSON)</span>
        <textarea
          className={styles.jsonArea}
          rows={12}
          spellCheck={false}
          value={draft.content}
          onChange={(e) => setDraft({ ...draft, content: e.target.value })}
        />
      </label>
      <p className={styles.modalNote}>
        Format: {"{"}&quot;pages&quot;: [{"{"}&quot;text&quot;, &quot;image&quot;,
        &quot;alt&quot;{"}"}], &quot;quiz&quot;: [{"{"}&quot;id&quot;, &quot;prompt&quot;,
        &quot;options&quot;, &quot;answer&quot;{"}"}]{"}"}. Yangi kitob uchun shu yerga tayyor
        JSON joylashtiring.
      </p>

      {story && (
        <p className={styles.updated}>
          Oxirgi o‘zgarish: {formatDateTime(story.updatedAt)} ·{" "}
          {story.archived ? "Arxivlangan" : "Faol"}
        </p>
      )}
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
        <Button type="submit" size="sm" disabled={busy}>
          {busy ? "Saqlanmoqda…" : "Saqlash"}
        </Button>
        {story && (
          <Button
            type="button"
            size="sm"
            variant="secondary"
            icon={
              story.archived ? (
                <ArchiveRestore size={14} />
              ) : (
                <Archive size={14} />
              )
            }
            disabled={busy}
            onClick={() => void toggleArchive()}
          >
            {story.archived ? "Arxivdan chiqarish" : "Arxivlash"}
          </Button>
        )}
        {story && (
          <Button
            type="button"
            size="sm"
            variant="quiet"
            icon={<Trash2 size={14} />}
            disabled={busy}
            onClick={() => void remove()}
          >
            O‘chirish
          </Button>
        )}
      </div>
    </form>
  );
}

export function ControlBooks() {
  const [query, setQuery] = useState("");
  const [search, setSearch] = useState("");
  const [category, setCategory] = useState("");
  const [premium, setPremium] = useState<"" | "1" | "0">("");
  const [status, setStatus] = useState<"" | "published" | "draft" | "archived">(
    "",
  );
  const [rows, setRows] = useState<ControlStoryBrief[] | null>(null);
  const [categories, setCategories] = useState<string[]>([]);
  const [selected, setSelected] = useState<string | null>(null);
  const [creating, setCreating] = useState(false);
  const [error, setError] = useState("");
  const [reloadKey, setReloadKey] = useState(0);

  useEffect(() => {
    const timer = window.setTimeout(() => setSearch(query.trim()), 300);
    return () => window.clearTimeout(timer);
  }, [query]);

  useEffect(() => {
    let alive = true;
    api.control
      .stories({ q: search, category, premium, status })
      .then((result) => {
        if (!alive) return;
        setRows(result.stories);
        setCategories(result.categories);
        setError("");
      })
      .catch((cause) => {
        if (alive) setError(errorMessage(cause, "Kitoblar yuklanmadi."));
      });
    return () => {
      alive = false;
    };
  }, [search, category, premium, status, reloadKey]);

  const covers = useMemo(
    () =>
      Array.from(
        new Set((rows ?? []).map((row) => row.cover).filter(Boolean)),
      ).sort(),
    [rows],
  );

  const reload = () => setReloadKey((key) => key + 1);

  return (
    <section className={styles.section}>
      <div className={styles.usersBar}>
        <div className={styles.searchWrap}>
          <Search size={15} />
          <input
            type="search"
            placeholder="Nom, slug yoki muallif"
            aria-label="Kitob qidirish"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
          />
        </div>
        <div className={styles.filterRow}>
          <select
            aria-label="Kategoriya"
            value={category}
            onChange={(e) => setCategory(e.target.value)}
          >
            <option value="">Barcha kategoriyalar</option>
            {categories.map((item) => (
              <option key={item} value={item}>
                {item}
              </option>
            ))}
          </select>
          <select
            aria-label="Premium"
            value={premium}
            onChange={(e) => setPremium(e.target.value as typeof premium)}
          >
            <option value="">Premium: barchasi</option>
            <option value="1">Faqat premium</option>
            <option value="0">Premium emas</option>
          </select>
          <select
            aria-label="Holat"
            value={status}
            onChange={(e) => setStatus(e.target.value as typeof status)}
          >
            <option value="">Barcha holatlar</option>
            <option value="published">Nashrda</option>
            <option value="draft">Qoralama</option>
            <option value="archived">Arxivlangan</option>
          </select>
        </div>
        <Button
          size="sm"
          icon={<Plus size={15} />}
          onClick={() => {
            setCreating(true);
            setSelected(null);
          }}
        >
          Yangi kitob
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
                <th>Kitob</th>
                <th>Kategoriya</th>
                <th>Holat</th>
                <th>Narx</th>
                <th>Sahifa</th>
                <th></th>
              </tr>
            </thead>
            <tbody>
              {(rows ?? []).map((row) => (
                <tr
                  key={row.id}
                  className={
                    selected === row.id ? styles.rowSelected : styles.rowLink
                  }
                >
                  <td>
                    {row.title}
                    {row.premium && <span className={styles.badge}>Premium</span>}
                    {row.author && (
                      <span className={styles.rowMeta}>{row.author}</span>
                    )}
                  </td>
                  <td>{row.category || "—"}</td>
                  <td>
                    {row.archived
                      ? "Arxivlangan"
                      : row.status === "published"
                        ? "Nashrda"
                        : "Qoralama"}
                  </td>
                  <td>{row.price ? `${row.price} so‘m` : "Bepul"}</td>
                  <td>
                    {row.pageCount} sahifa · {row.questionCount} savol
                  </td>
                  <td>
                    <Button
                      size="sm"
                      variant="quiet"
                      onClick={() => {
                        setCreating(false);
                        setSelected(row.id);
                      }}
                    >
                      Tahrirlash
                    </Button>
                  </td>
                </tr>
              ))}
              {rows?.length === 0 && (
                <tr>
                  <td colSpan={6} className={styles.empty}>
                    Kitob topilmadi.
                  </td>
                </tr>
              )}
              {rows === null && !error && (
                <tr>
                  <td colSpan={6} className={styles.empty}>
                    Yuklanmoqda…
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
        {(selected || creating) && (
          <StoryEditor
            key={selected ?? "new"}
            storyId={creating ? null : selected}
            covers={covers}
            onSaved={reload}
            onDeleted={() => {
              setSelected(null);
              setCreating(false);
              reload();
            }}
            onClose={() => {
              setSelected(null);
              setCreating(false);
            }}
          />
        )}
      </div>
    </section>
  );
}
