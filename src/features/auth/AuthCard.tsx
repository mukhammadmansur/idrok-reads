import {
  ArrowRight,
  BookOpen,
  Check,
  KeyRound,
  Mail,
  ShieldCheck,
  UserRound,
} from "lucide-react";
import { useState, type FormEvent } from "react";
import { useNavigate, useSearchParams } from "react-router-dom";
import { Button } from "../../design-system/Button";
import { api } from "../../lib/api";
import { useProgress } from "../../lib/context";
import { GoogleButton } from "./GoogleButton";
import styles from "./AuthCard.module.css";

export function AuthCard({
  mode,
  onMode,
  parent = false,
}: {
  mode: "login" | "register";
  onMode: (mode: "login" | "register") => void;
  parent?: boolean;
}) {
  const navigate = useNavigate();
  const [params] = useSearchParams();
  const resetToken = params.get("reset") ?? "";
  const { login, register, resetPassword, googleLogin, syncError } =
    useProgress();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [googleAvailable, setGoogleAvailable] = useState<boolean | null>(null);
  const [forgot, setForgot] = useState(false);
  const [resetSent, setResetSent] = useState(false);

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    setError("");
    if (mode === "register" && password !== confirm) {
      setError("Parollar bir xil bo‘lsin.");
      return;
    }
    setBusy(true);
    try {
      await (mode === "login" ? login : register)(email.trim(), password);
      setPassword("");
      setConfirm("");
      navigate(parent ? "/parent" : "/account");
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Qayta urinib ko‘ring.");
    } finally {
      setBusy(false);
    }
  };

  const sendResetLink = async (event: FormEvent) => {
    event.preventDefault();
    setError("");
    setBusy(true);
    try {
      await api.requestPasswordReset(email.trim());
      setResetSent(true);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Qayta urinib ko‘ring.");
    } finally {
      setBusy(false);
    }
  };

  const applyReset = async (event: FormEvent) => {
    event.preventDefault();
    setError("");
    if (password !== confirm) {
      setError("Parollar bir xil bo‘lsin.");
      return;
    }
    setBusy(true);
    try {
      await resetPassword(resetToken, password);
      setPassword("");
      setConfirm("");
      navigate(parent ? "/parent" : "/account");
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Qayta urinib ko‘ring.");
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className={styles.layout}>
      <aside className={styles.aside}>
        <span className={styles.asideIcon}>
          <ShieldCheck size={30} />
        </span>
        <span className={styles.eyebrow}>
          {parent ? "OTA-ONALAR PANELI" : "OTA-ONALAR UCHUN"}
        </span>
        <h1>
          {parent
            ? "Farzandingizning o‘qish yo‘lini birga kuzatamiz."
            : "O‘qish sayohati saqlanib qolsin."}
        </h1>
        <p>
          Akkaunt ota-ona uchun. Farzandingizga e-mail yoki parol kerak emas —
          faqat ismi va belgisi.
        </p>
        <ul className={styles.benefits}>
          <li>
            <Check size={17} />
            Har bir farzandga alohida profil
          </li>
          <li>
            <Check size={17} />
            O‘qish va savol natijalari bir joyda
          </li>
          <li>
            <Check size={17} />
            Boshqa qurilmada davom ettirish
          </li>
        </ul>
      </aside>

      <section className={styles.panel} aria-labelledby="auth-title">
        {resetToken ? (
          <>
            <div className={styles.heading}>
              <span className={styles.headingIcon}>
                <KeyRound size={20} />
              </span>
              <div>
                <h2 id="auth-title">Yangi parol o‘rnatish</h2>
                <p>Havola orqali kelganingiz uchun faqat yangi parol kerak.</p>
              </div>
            </div>
            <form
              className={styles.form}
              onSubmit={(event) => void applyReset(event)}
            >
              <label htmlFor="reset-password">Yangi parol</label>
              <input
                id="reset-password"
                type="password"
                autoComplete="new-password"
                minLength={12}
                maxLength={128}
                required
                value={password}
                onChange={(event) => setPassword(event.target.value)}
              />
              <label htmlFor="reset-confirm">Parolni qayta kiriting</label>
              <input
                id="reset-confirm"
                type="password"
                autoComplete="new-password"
                minLength={12}
                maxLength={128}
                required
                value={confirm}
                onChange={(event) => setConfirm(event.target.value)}
              />
              <p className={styles.hint}>Kamida 12 belgi.</p>
              <Button size="lg" type="submit" disabled={busy} full>
                <span>{busy ? "Kutilmoqda…" : "Parolni yangilash"}</span>
                <ArrowRight size={19} />
              </Button>
              {(error || syncError) && (
                <p className={styles.error} role="alert">
                  {error || syncError}
                </p>
              )}
            </form>
            <div className={styles.help}>
              <BookOpen size={18} />
              <p>
                Yangi parol bilan avtomatik kirasiz. Eski Qurilmalardagi
                sessiyalar yopiladi.
              </p>
            </div>
          </>
        ) : forgot ? (
          <>
            <div className={styles.heading}>
              <span className={styles.headingIcon}>
                <Mail size={20} />
              </span>
              <div>
                <h2 id="auth-title">Parolni tiklash</h2>
                <p>
                  {resetSent
                    ? "Agar bu e-mail bilan akkaunt bo‘lsa, tiklash havolasi yubordik. E-pochta qutingni tekshir (30 daqiqa ichida kirish)."
                    : "Akkaunt e-mailingizni kiriting — tiklash havolasini yuboramiz."}
                </p>
              </div>
            </div>
            {resetSent ? (
              <Button
                variant="secondary"
                size="lg"
                full
                onClick={() => {
                  setForgot(false);
                  setResetSent(false);
                  setError("");
                }}
              >
                <span>Kirishga qaytish</span>
              </Button>
            ) : (
              <form
                className={styles.form}
                onSubmit={(event) => void sendResetLink(event)}
              >
                <label htmlFor="forgot-email">E-mail</label>
                <input
                  id="forgot-email"
                  type="email"
                  autoComplete="email"
                  maxLength={254}
                  required
                  value={email}
                  onChange={(event) => setEmail(event.target.value)}
                />
                <Button size="lg" type="submit" disabled={busy} full>
                  <span>
                    {busy ? "Yuborilmoqda…" : "Tiklash havolasini yuborish"}
                  </span>
                  <ArrowRight size={19} />
                </Button>
                {error && (
                  <p className={styles.error} role="alert">
                    {error}
                  </p>
                )}
                <button
                  type="button"
                  className={styles.guest}
                  onClick={() => {
                    setForgot(false);
                    setError("");
                  }}
                >
                  <span>Kirishga qaytish</span>
                </button>
              </form>
            )}
          </>
        ) : (
          <>
        <div className={styles.tabs} role="group" aria-label="Akkaunt usuli">
          <button
            type="button"
            aria-pressed={mode === "login"}
            className={mode === "login" ? styles.tabActive : ""}
            onClick={() => onMode("login")}
          >
            Kirish
          </button>
          <button
            type="button"
            aria-pressed={mode === "register"}
            className={mode === "register" ? styles.tabActive : ""}
            onClick={() => onMode("register")}
          >
            Ro‘yxatdan o‘tish
          </button>
        </div>

        <div className={styles.heading}>
          <span className={styles.headingIcon}>
            <UserRound size={20} />
          </span>
          <div>
            <h2 id="auth-title">
              {mode === "login" ? "Akkauntga kirish" : "Yangi akkaunt yaratish"}
            </h2>
            <p>
              {mode === "login"
                ? "E-mail va parolingizni kiriting."
                : "Kamida 12 belgili parol o‘ylab toping."}
            </p>
          </div>
        </div>

        <GoogleButton
          onAvailable={setGoogleAvailable}
          onCredential={async (credential) => {
            await googleLogin(credential);
            navigate(parent ? "/parent" : "/account");
          }}
        />

        {googleAvailable && (
          <div className={styles.divider}>
            <span>yoki e-mail orqali</span>
          </div>
        )}

        <form className={styles.form} onSubmit={(event) => void submit(event)}>
          <label htmlFor="auth-email">Ota-onaning e-maili</label>
          <input
            id="auth-email"
            type="email"
            autoComplete="email"
            maxLength={254}
            required
            value={email}
            onChange={(event) => setEmail(event.target.value)}
          />
          <label htmlFor="auth-password">Parol</label>
          <input
            id="auth-password"
            type="password"
            autoComplete={mode === "login" ? "current-password" : "new-password"}
            minLength={mode === "register" ? 12 : 1}
            maxLength={128}
            required
            value={password}
            onChange={(event) => setPassword(event.target.value)}
          />
          {mode === "register" && (
            <>
              <label htmlFor="auth-confirm">Parolni qayta kiriting</label>
              <input
                id="auth-confirm"
                type="password"
                autoComplete="new-password"
                minLength={12}
                maxLength={128}
                required
                value={confirm}
                onChange={(event) => setConfirm(event.target.value)}
              />
              <p className={styles.hint}>
                Kamida 12 belgi. Parolni hech kimga bermang.
              </p>
            </>
          )}
          <Button size="lg" type="submit" disabled={busy} full>
            <span>
              {busy
                ? "Kutilmoqda…"
                : mode === "login"
                  ? "Akkauntga kirish"
                  : "Akkaunt yaratish"}
            </span>
            <ArrowRight size={19} />
          </Button>
          {(error || syncError) && (
            <p className={styles.error} role="alert">
              {error || syncError}
            </p>
          )}
          {mode === "login" && (
            <button
              type="button"
              className={styles.guest}
              onClick={() => {
                setForgot(true);
                setError("");
              }}
            >
              Parolni unutdingizmi?
            </button>
          )}
        </form>

        <div className={styles.help}>
          <BookOpen size={18} />
          <p>
            Bolaga akkaunt kerak emas. U faqat ismi va belgisi bilan kiradi.
          </p>
        </div>

        <button
          type="button"
          className={styles.guest}
          onClick={() => navigate("/")}
        >
          Hozircha mehmon bo‘lib o‘qish
          <ArrowRight size={16} />
        </button>
          </>
        )}
      </section>
    </div>
  );
}
