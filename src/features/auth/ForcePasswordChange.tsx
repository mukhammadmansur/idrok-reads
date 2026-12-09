import { useState, type FormEvent } from "react";
import { Eye, EyeOff, KeyRound, LogOut } from "lucide-react";
import { Button } from "../../design-system/Button";
import { useProgress } from "../../lib/context";
import styles from "./ForcePasswordChange.module.css";

/**
 * Shown app-wide when staff created the account with a temporary password
 * (user.mustChangePassword). Nothing else renders until it is replaced.
 */
export function ForcePasswordChange() {
  const { changePassword, logout, user } = useProgress();
  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [show, setShow] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    setError("");
    if (password !== confirm) {
      setError("Parollar bir xil bo‘lsin.");
      return;
    }
    setBusy(true);
    try {
      await changePassword(password);
    } catch (cause) {
      setError(
        cause instanceof Error ? cause.message : "Parol yangilanmadi.",
      );
    } finally {
      setBusy(false);
    }
  };

  return (
    <main className={styles.page}>
      <form className={styles.card} onSubmit={(e) => void submit(e)}>
        <span className={styles.icon}>
          <KeyRound size={24} />
        </span>
        <h1>Yangi parol o‘rnating</h1>
        <p>
          {user?.name ? `${user.name}, ` : ""}hisobingiz vaqtinchalik parol bilan
          yaratilgan. Davom etish uchun yangi parol kiriting.
        </p>
        <label htmlFor="force-password">Yangi parol</label>
        <div className={styles.passwordWrap}>
          <input
            id="force-password"
            type={show ? "text" : "password"}
            autoComplete="new-password"
            minLength={12}
            maxLength={128}
            required
            value={password}
            onChange={(e) => setPassword(e.target.value)}
          />
          <button
            type="button"
            className={styles.reveal}
            aria-label={show ? "Parolni yashirish" : "Parolni ko‘rsatish"}
            onClick={() => setShow((v) => !v)}
          >
            {show ? <EyeOff size={17} /> : <Eye size={17} />}
          </button>
        </div>
        <label htmlFor="force-confirm">Parolni qayta kiriting</label>
        <input
          id="force-confirm"
          type={show ? "text" : "password"}
          autoComplete="new-password"
          minLength={12}
          maxLength={128}
          required
          value={confirm}
          onChange={(e) => setConfirm(e.target.value)}
        />
        <p className={styles.hint}>
          Kamida 12 belgi. Boshqa qurilmalardagi sessiyalar yopiladi.
        </p>
        {error && (
          <p className={styles.error} role="alert">
            {error}
          </p>
        )}
        <Button type="submit" size="lg" full disabled={busy}>
          {busy ? "Saqlanmoqda…" : "Parolni saqlash"}
        </Button>
        <Button
          variant="quiet"
          size="sm"
          icon={<LogOut size={14} />}
          onClick={() => void logout().catch(() => undefined)}
        >
          Akkauntdan chiqish
        </Button>
      </form>
    </main>
  );
}