import { useState, type FormEvent } from "react";
import { Link } from "react-router-dom";
import { Check, Pencil, Plus, Trash2, Users, X } from "lucide-react";
import { Avatar, STORYBOOK_AVATARS, type AvatarId } from "../../design-system/Avatar";
import { maxChildrenForPlan } from "../../content/premium";
import { useProgress } from "../../lib/context";
import {
  getChildAge,
  setChildAge,
  type AgeGroup,
} from "../../lib/childPrefs";
import type { ChildProfile } from "../../lib/api";
import styles from "./ParentChildrenTab.module.css";

const AGE_GROUPS: AgeGroup[] = ["5-6", "7-8", "9-11"];

function formatDate(value: string) {
  try {
    const date = new Date(value);
    const day = String(date.getDate()).padStart(2, "0");
    const month = String(date.getMonth() + 1).padStart(2, "0");
    return `${day}.${month}.${date.getFullYear()}`;
  } catch {
    return "";
  }
}

export function ParentChildrenTab() {
  const {
    children: profiles,
    createChild,
    deleteChild,
    updateChild,
    subscription,
  } = useProgress();
  const maxProfiles = maxChildrenForPlan(subscription);
  const childLimitReached = profiles.length >= maxProfiles && maxProfiles < 6;

  const [name, setName] = useState("");
  const [avatar, setAvatar] = useState<AvatarId>("lion");
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");

  // Editing an existing profile
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editName, setEditName] = useState("");
  const [editAvatar, setEditAvatar] = useState<AvatarId>("lion");
  const [editAge, setEditAge] = useState<AgeGroup | undefined>(undefined);
  const [saving, setSaving] = useState(false);

  const handleAdd = async (event: FormEvent) => {
    event.preventDefault();
    setMessage("");
    setError("");
    if (!name.trim() || busy) return;
    setBusy(true);
    try {
      await createChild(name.trim(), avatar);
      setMessage(`${name.trim()} profili qo‘shildi. Endi kitob o‘qishni boshlashi mumkin ✓`);
      setName("");
    } catch (cause) {
      setError(
        cause instanceof Error ? cause.message : "Profil qo‘shilmadi.",
      );
    } finally {
      setBusy(false);
    }
  };

  const startEdit = (profile: ChildProfile) => {
    setEditingId(profile.id);
    setEditName(profile.name);
    setEditAvatar(profile.avatar);
    setEditAge(getChildAge(profile.id));
    setMessage("");
    setError("");
  };

  const cancelEdit = () => {
    setEditingId(null);
    setSaving(false);
  };

  const handleSave = async () => {
    const trimmed = editName.trim();
    if (!editingId || trimmed.length < 2 || saving) return;
    setSaving(true);
    setError("");
    try {
      await updateChild(editingId, { name: trimmed, avatar: editAvatar });
      setChildAge(editingId, editAge ?? null);
      setMessage("Profil yangilandi.");
      setEditingId(null);
    } catch (cause) {
      setError(
        cause instanceof Error ? cause.message : "Profil yangilanmadi.",
      );
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async (id: string, childName: string) => {
    if (!confirm(`Haqiqatan ham ${childName} profilini o‘chirmoqchimisiz? Barcha natijalari ham o‘chadi.`))
      return;
    setMessage("");
    setError("");
    try {
      await deleteChild(id);
      setMessage(`${childName} profili o‘chirildi.`);
    } catch (cause) {
      setError(
        cause instanceof Error ? cause.message : "Profil o‘chirilmadi.",
      );
    }
  };

  return (
    <div className={styles.page}>
      <header className={styles.heading}>
        <span className={styles.eyebrow}>PROFILLAR</span>
        <h1>Farzandlar</h1>
        <p>Har bir bola o‘z nomi va qahramoni bilan o‘qiydi.</p>
      </header>

      {message && <p className={styles.message}>{message}</p>}
      {error && <p className={styles.error}>{error}</p>}

      <section className={styles.card} aria-labelledby="children-title">
        <div className={styles.cardHead}>
          <Users size={22} style={{ color: "var(--accent)" }} />
          <div>
            <h2 id="children-title">Oiladagi profillar</h2>
            <p>{profiles.length} / 6 ta profil</p>
          </div>
        </div>

        <div className={styles.list}>
          {profiles.map((profile) => {
            const editing = editingId === profile.id;
            const profileAge = getChildAge(profile.id);
            return (
              <div
                key={profile.id}
                className={`${styles.item} ${editing ? styles.itemEditing : ""}`}
              >
                {editing ? (
                  <div className={styles.editPanel}>
                    <div className={styles.field}>
                      <label
                        htmlFor={`edit-name-${profile.id}`}
                        className={styles.label}
                      >
                        Ismi
                      </label>
                      <input
                        id={`edit-name-${profile.id}`}
                        type="text"
                        minLength={2}
                        maxLength={20}
                        className={styles.input}
                        value={editName}
                        onChange={(event) => setEditName(event.target.value)}
                      />
                    </div>

                    <div className={styles.field}>
                      <span className={styles.label}>Qahramon</span>
                      <div className={styles.avatarGrid}>
                        {STORYBOOK_AVATARS.map((item) => {
                          const active = editAvatar === item.id;
                          return (
                            <button
                              key={item.id}
                              type="button"
                              className={`${styles.avatarPick} ${active ? styles.avatarPickActive : ""}`}
                              onClick={() => setEditAvatar(item.id)}
                              aria-pressed={active}
                              aria-label={item.label}
                              title={item.label}
                            >
                              <Avatar avatar={item.id} size={40} eager />
                            </button>
                          );
                        })}
                      </div>
                    </div>

                    <div className={styles.field}>
                      <span className={styles.label}>Yoshi</span>
                      <div className={styles.ageRow}>
                        {AGE_GROUPS.map((group) => (
                          <button
                            key={group}
                            type="button"
                            className={`${styles.agePill} ${editAge === group ? styles.agePillActive : ""}`}
                            aria-pressed={editAge === group}
                            onClick={() =>
                              setEditAge(editAge === group ? undefined : group)
                            }
                          >
                            {group} yosh
                          </button>
                        ))}
                      </div>
                      <p className={styles.ageHint}>
                        Tavsiya etiladigan kitoblar shunga mos tanlanadi.
                      </p>
                    </div>

                    <div className={styles.formActions}>
                      <button
                        type="button"
                        className={styles.cancelBtn}
                        onClick={cancelEdit}
                      >
                        <X size={16} />
                        Bekor qilish
                      </button>
                      <button
                        type="button"
                        className={styles.submitBtn}
                        disabled={saving || editName.trim().length < 2}
                        onClick={() => void handleSave()}
                      >
                        <Check size={17} />
                        {saving ? "Saqlanmoqda…" : "Saqlash"}
                      </button>
                    </div>
                  </div>
                ) : (
                  <>
                    <div className={styles.itemInfo}>
                      <Avatar avatar={profile.avatar} size={46} />
                      <div>
                        <strong>{profile.name}</strong>
                        <small>
                          {profile.createdAt
                            ? `${formatDate(profile.createdAt)} dan beri`
                            : "Profil"}
                          {profileAge ? ` · ${profileAge} yosh` : ""}
                        </small>
                      </div>
                    </div>
                    <div className={styles.itemActions}>
                      <button
                        type="button"
                        className={styles.editBtn}
                        onClick={() => startEdit(profile)}
                        aria-label={`${profile.name} profilini tahrirlash`}
                      >
                        <Pencil size={15} />
                        Tahrirlash
                      </button>
                      {profiles.length > 1 && (
                        <button
                          type="button"
                          className={styles.deleteBtn}
                          onClick={() => void handleDelete(profile.id, profile.name)}
                          aria-label={`${profile.name} profilini o‘chirish`}
                          title="Profilni o‘chirish"
                        >
                          <Trash2 size={16} />
                        </button>
                      )}
                    </div>
                  </>
                )}
              </div>
            );
          })}
        </div>
      </section>

      {profiles.length < 6 && !childLimitReached && (
        <form onSubmit={handleAdd} className={styles.card}>
          <div className={styles.cardHead}>
            <Plus size={22} style={{ color: "var(--accent)" }} />
            <div>
              <h2>Yangi profil</h2>
              <p>Ism va qahramonni tanlang — tamom.</p>
            </div>
          </div>

          <div className={styles.field}>
            <label htmlFor="new-child-name" className={styles.label}>
              Ismi
            </label>
            <input
              id="new-child-name"
              type="text"
              required
              minLength={2}
              maxLength={20}
              className={styles.input}
              placeholder="Masalan, Madina"
              value={name}
              onChange={(e) => setName(e.target.value)}
            />
          </div>

          <div className={styles.field}>
            <span className={styles.label}>Qahramon</span>
            <div className={styles.avatarGrid}>
              {STORYBOOK_AVATARS.map((item) => {
                const active = avatar === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    className={`${styles.avatarPick} ${active ? styles.avatarPickActive : ""}`}
                    onClick={() => setAvatar(item.id)}
                    aria-pressed={active}
                    aria-label={item.label}
                    title={item.label}
                  >
                    <Avatar avatar={item.id} size={40} eager />
                  </button>
                );
              })}
            </div>
          </div>

          <div className={styles.formActions}>
            <button
              type="submit"
              className={styles.submitBtn}
              disabled={busy || name.trim().length < 2}
            >
              <Check size={17} />
              {busy ? "Qo‘shilmoqda…" : "Qo‘shish"}
            </button>
          </div>
        </form>
      )}

      {childLimitReached && (
        <p className={styles.limitNote}>
          {subscription
            ? `${subscription.planName} tarifida ${maxProfiles} ta bola profili bo‘ladi.`
            : "Tekin tarifda bitta bola profili bo‘ladi."}{" "}
          Qo‘shimcha profillar uchun{" "}
          <Link to="/parent/shop">obunani rasmiylashtiring</Link>.
        </p>
      )}
    </div>
  );
}
