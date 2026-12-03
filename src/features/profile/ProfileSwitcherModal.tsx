import { useCallback, useState, type FormEvent } from "react";
import { Check, Pencil, Plus, X } from "lucide-react";
import { Link } from "react-router-dom";
import { Avatar, STORYBOOK_AVATARS, type AvatarId } from "../../design-system/Avatar";
import { maxChildrenForPlan } from "../../content/premium";
import { useProgress } from "../../lib/context";
import { api, ApiError, type ParentAccess } from "../../lib/api";
import { ParentalGateModal } from "../parent/ParentalGateModal";
import styles from "./ProfileSwitcherModal.module.css";

interface ProfileSwitcherModalProps {
  isOpen: boolean;
  onClose: () => void;
}

export function ProfileSwitcherModal({
  isOpen,
  onClose,
}: ProfileSwitcherModalProps) {
  const {
    user,
    children: profiles,
    selectedChildId,
    selectChild,
    createChild,
    setToast,
    subscription,
  } = useProgress();

  const maxProfiles = maxChildrenForPlan(subscription);
  const childLimitReached = profiles.length >= maxProfiles && maxProfiles < 6;

  const [creating, setCreating] = useState(false);
  const [name, setName] = useState("");
  const [avatar, setAvatar] = useState<AvatarId>("lion");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [showGate, setShowGate] = useState(false);
  const [parentStatus, setParentStatus] = useState<ParentAccess | null>(null);

  const loadParentStatus = useCallback(async () => {
    if (!user) {
      setParentStatus(null);
      return;
    }
    try {
      setParentStatus(await api.parentStatus());
    } catch {
      setParentStatus(null);
    }
  }, [user]);

  if (!isOpen) return null;

  const handleSelect = async (id: string) => {
    if (busy) return;
    setBusy(true);
    setError("");
    try {
      await selectChild(id);
      onClose();
    } catch (cause) {
      setError(
        cause instanceof Error ? cause.message : "Profil almashtirilmadi.",
      );
    } finally {
      setBusy(false);
    }
  };

  const handleCreate = async (event: FormEvent) => {
    event.preventDefault();
    if (!name.trim() || busy) return;
    setBusy(true);
    setError("");
    try {
      await createChild(name.trim(), avatar);
      const childName = name.trim();
      setName("");
      setCreating(false);
      onClose();
      setToast(`${childName} profili muvaffaqiyatli qo‘shildi ✓`);
    } catch (cause) {
      if (cause instanceof ApiError && cause.code === "parent_locked") {
        await loadParentStatus();
        setShowGate(true);
      } else {
        setError(cause instanceof Error ? cause.message : "Profil qo‘shilmadi.");
      }
    } finally {
      setBusy(false);
    }
  };

  const handleGateSuccess = async () => {
    setShowGate(false);
    if (!name.trim()) return;
    setBusy(true);
    setError("");
    try {
      await createChild(name.trim(), avatar);
      const childName = name.trim();
      setName("");
      setCreating(false);
      onClose();
      setToast(`${childName} profili muvaffaqiyatli qo‘shildi ✓`);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Profil qo‘shilmadi.");
    } finally {
      setBusy(false);
    }
  };

  return (
    <div
      className={styles.backdrop}
      role="dialog"
      aria-modal="true"
      aria-labelledby="switcher-modal-title"
    >
      <div className={styles.modal}>
        <button
          type="button"
          className={styles.closeButton}
          onClick={onClose}
          aria-label="Yopish"
        >
          <X size={20} />
        </button>

        <div className={styles.header}>
          <h2 id="switcher-modal-title" className={styles.title}>
            Kim o‘qiydi?
          </h2>
          <p className={styles.subtitle}>
            O‘z qahramoningni tanla va sayohatni davom ettir.
          </p>
        </div>

        {!creating ? (
          <>
          <div className={styles.grid}>
            {profiles.map((profile) => {
              const active = profile.id === selectedChildId;
              return (
                <button
                  key={profile.id}
                  type="button"
                  className={`${styles.card} ${active ? styles.cardActive : ""}`}
                  onClick={() => void handleSelect(profile.id)}
                  aria-pressed={active}
                  disabled={busy}
                >
                  <Avatar avatar={profile.avatar} size={56} />
                  <span className={styles.name}>{profile.name}</span>
                  {active && (
                    <span className={styles.activeCheck} aria-label="Tanlangan">
                      <Check size={14} strokeWidth={2.5} />
                    </span>
                  )}
                </button>
              );
            })}

            {profiles.length < 6 && !childLimitReached && (
              <button
                type="button"
                className={`${styles.card} ${styles.addCard}`}
                onClick={() => setCreating(true)}
                disabled={busy}
              >
                <span className={styles.addIcon}>
                  <Plus size={24} />
                </span>
                <span className={styles.addText}>Farzandingizni qo‘shing</span>
              </button>
            )}
          </div>

          {childLimitReached && (
            <p className={styles.limitNote}>
              Tekin tarifda bitta bola profili bo‘ladi. Yana profil qo‘shish
              uchun{" "}
              <a
                href="https://t.me/idrok_admin"
                target="_blank"
                rel="noreferrer"
              >
                @idrok_admin
              </a>{" "}
              orqali obunani rasmiylashtiring.
            </p>
          )}

          {error && <div className={styles.errorAlert}>{error}</div>}

          <Link
            to="/profile"
            className={styles.editLink}
            onClick={onClose}
          >
            <Pencil size={15} />
            O‘z profilimni tahrirlash
          </Link>
          </>
        ) : (
          <form onSubmit={handleCreate} className={styles.createForm}>
            <div className={styles.formHead}>
              <span className={styles.formTitle}>Farzandingizni qo‘shing</span>
            </div>

            <label htmlFor="switcher-child-name" className="sr-only">
              Farzandingizning ismi
            </label>
            <input
              id="switcher-child-name"
              className={styles.nameInput}
              type="text"
              required
              minLength={2}
              maxLength={20}
              placeholder="Masalan, Madina"
              value={name}
              onChange={(e) => setName(e.target.value)}
              autoFocus
            />

            <div className={styles.avatarSelectRow}>
              {STORYBOOK_AVATARS.map((item) => (
                <button
                  key={item.id}
                  type="button"
                  className={`${styles.avatarPickBtn} ${avatar === item.id ? styles.avatarPickActive : ""}`}
                  onClick={() => setAvatar(item.id)}
                  aria-label={item.label}
                  title={item.label}
                >
                  <Avatar avatar={item.id} size={42} />
                </button>
              ))}
            </div>

            {error && <div className={styles.errorAlert}>{error}</div>}

            <div className={styles.formActions}>
              <button
                type="button"
                className={styles.cancelBtn}
                onClick={() => {
                  setError("");
                  setCreating(false);
                }}
                disabled={busy}
              >
                Bekor qilish
              </button>
              <button
                type="submit"
                className={styles.submitBtn}
                disabled={busy || name.trim().length < 2}
              >
                {busy ? "Saqlanmoqda…" : "Qo‘shish"}
              </button>
            </div>
          </form>
        )}

        <ParentalGateModal
          isOpen={showGate}
          parentStatus={parentStatus}
          onRefreshStatus={loadParentStatus}
          onClose={() => setShowGate(false)}
          onSuccess={() => void handleGateSuccess()}
        />
      </div>
    </div>
  );
}
