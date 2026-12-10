import {
  ArrowRight,
  BookOpen,
  Check,
  Eye,
  EyeOff,
  KeyRound,
  MessageCircle,
  ShieldCheck,
  UserRound,
} from "lucide-react";
import { useState, type FormEvent } from "react";
import { useNavigate, useSearchParams } from "react-router-dom";
import { Button, buttonClass } from "../../design-system/Button";
import { Credit } from "../../design-system/Credit";
import { useProgress } from "../../lib/context";
import { GoogleButton, useGoogleAvailable } from "./GoogleButton";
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
  const [identifier, setIdentifier] = useState("");
  const [phone, setPhone] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [remember, setRemember] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const googleAvailable = useGoogleAvailable();
  const [forgot, setForgot] = useState(false);

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    setError("");
    if (mode === "register" && password !== confirm) {
      setError("Parollar bir xil bo‘lsin.");
      return;
    }
    setBusy(true);
    try {
      if (mode === "login") {
        await login(identifier.trim(), password, remember);
      } else {
        await register({
          phone: phone.trim(),
          password,
          ...(email.trim() ? { email: email.trim() } : {}),
          remember,
        });
      }
      setPassword("");
      setConfirm("");
      navigate(parent ? "/parent" : "/account");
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
          Akkaunt ota-ona uchun. Farzandingizga telefon yoki parol kerak emas —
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
                <MessageCircle size={20} />
              </span>
              <div>
                <h2 id="auth-title">Parolni tiklash</h2>
                <p>Parolni faqat admin tiklay oladi — bu xavfsiz va bepul yo‘l.</p>
              </div>
            </div>
            <ol className={styles.resetSteps}>
              <li>
                Telegram’da <strong>@idrok_admin</strong> ga yozing va akkaunt
                telefon yoki e-mailingizni ayting.
              </li>
              <li>
                Admin sizga bir marta ishlatiladigan <strong>tiklash havolasini</strong>{" "}
                yuboradi (30 daqiqa yashaydi).
              </li>
              <li>
                Havolani ochib yangi parol kiriting — hammasi tayyor!
              </li>
            </ol>
            <a
              href="https://t.me/idrok_admin"
              target="_blank"
              rel="noreferrer"
              className={buttonClass({ size: "lg", full: true })}
            >
              <MessageCircle size={19} />
              <span>@idrok_admin bilan bog‘lanish</span>
            </a>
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
                ? "Telefon (yoki e-mail) va parolingizni kiriting."
                : "Telefon raqamingiz bilan ro‘yxatdan o‘ting."}
            </p>
          </div>
        </div>

        {googleAvailable === true && (
          <GoogleButton
            onCredential={async (credential) => {
              await googleLogin(credential);
              navigate(parent ? "/parent" : "/account");
            }}
          />
        )}

        {googleAvailable === true && (
          <div className={styles.divider}>
            <span>yoki telefon orqali</span>
          </div>
        )}

        <form className={styles.form} onSubmit={(event) => void submit(event)}>
          {mode === "login" ? (
            <>
              <label htmlFor="auth-identifier">Telefon yoki e-mail</label>
              <input
                id="auth-identifier"
                type="text"
                autoComplete="username"
                maxLength={254}
                required
                placeholder="+998 90 123 45 67"
                value={identifier}
                onChange={(event) => setIdentifier(event.target.value)}
              />
            </>
          ) : (
            <>
              <label htmlFor="auth-phone">Telefon raqamingiz</label>
              <input
                id="auth-phone"
                type="tel"
                autoComplete="tel"
                maxLength={24}
                required
                placeholder="+998 90 123 45 67 yoki 90 123 45 67"
                value={phone}
                onChange={(event) => setPhone(event.target.value)}
              />
            </>
          )}
          <label htmlFor="auth-password">Parol</label>
          <div className={styles.passwordWrap}>
            <input
              id="auth-password"
              type={showPassword ? "text" : "password"}
              autoComplete={mode === "login" ? "current-password" : "new-password"}
              minLength={mode === "register" ? 12 : 1}
              maxLength={128}
              required
              value={password}
              onChange={(event) => setPassword(event.target.value)}
            />
            <button
              type="button"
              className={styles.reveal}
              aria-label={showPassword ? "Parolni yashirish" : "Parolni ko‘rsatish"}
              onClick={() => setShowPassword((value) => !value)}
            >
              {showPassword ? <EyeOff size={18} /> : <Eye size={18} />}
            </button>
          </div>
          {mode === "register" && (
            <>
              <label htmlFor="auth-confirm">Parolni qayta kiriting</label>
              <div className={styles.passwordWrap}>
                <input
                  id="auth-confirm"
                  type={showPassword ? "text" : "password"}
                  autoComplete="new-password"
                  minLength={12}
                  maxLength={128}
                  required
                  value={confirm}
                  onChange={(event) => setConfirm(event.target.value)}
                />
              </div>
              <p className={styles.hint}>
                Kamida 12 belgi. Parolni hech kimga bermang.
              </p>
              <label htmlFor="auth-email">
                E-mail <span className={styles.optional}>(ixtiyoriy)</span>
              </label>
              <input
                id="auth-email"
                type="email"
                autoComplete="email"
                maxLength={254}
                placeholder="parolni tiklash uchun tavsiya etiladi"
                value={email}
                onChange={(event) => setEmail(event.target.value)}
              />
            </>
          )}
          <label className={styles.remember}>
            <input
              type="checkbox"
              checked={remember}
              onChange={(event) => setRemember(event.target.checked)}
            />
            <span>Meni eslab qol (30 kun)</span>
          </label>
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

        {/* Login and register are the first pages a grown-up sees, so the
            authorship line belongs here as much as in any footer. */}
        <Credit />
          </>
        )}
      </section>
    </div>
  );
}
