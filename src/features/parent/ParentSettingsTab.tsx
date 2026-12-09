import { useState, type FormEvent } from "react";
import { useNavigate } from "react-router-dom";
import { KeyRound, LogOut, ShieldCheck } from "lucide-react";
import { api } from "../../lib/api";
import { useProgress } from "../../lib/context";
import { GoogleButton, useGoogleAvailable } from "../auth/GoogleButton";
import { useParentAccess } from "./ParentGate";
import styles from "./ParentSettingsTab.module.css";

export function ParentSettingsTab() {
  const navigate = useNavigate();
  const { user, logout, login, register, googleLogin } = useProgress();
  const parentAccess = useParentAccess();
  const googleAvailable = useGoogleAvailable();

  // PIN state
  const [pin, setPin] = useState("");
  const [pinConfirm, setPinConfirm] = useState("");
  const [pinBusy, setPinBusy] = useState(false);
  const [pinMsg, setPinMsg] = useState("");
  const [pinError, setPinError] = useState("");

  // Auth form state if guest
  const [authMode, setAuthMode] = useState<"login" | "register">("register");
  const [identifier, setIdentifier] = useState("");
  const [phone, setPhone] = useState("");
  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [authBusy, setAuthBusy] = useState(false);
  const [authError, setAuthError] = useState("");

  const handleSetPin = async (e: FormEvent) => {
    e.preventDefault();
    setPinMsg("");
    setPinError("");
    if (pin.length !== 4 || !/^\d{4}$/.test(pin)) {
      setPinError("PIN-kod aynan 4 ta raqamdan iborat bo‘lsin.");
      return;
    }
    if (pin !== pinConfirm) {
      setPinError("PIN-kodlar mos kelmadi.");
      return;
    }
    setPinBusy(true);
    try {
      if (user) {
        await api.setParentPin(pin);
        await parentAccess?.refresh();
      } else {
        localStorage.setItem("iqro.guest_pin.v1", pin);
      }
      setPinMsg("4 xonali PIN-kod muvaffaqiyatli saqlandi.");
      setPin("");
      setPinConfirm("");
    } catch (cause) {
      setPinError(
        cause instanceof Error ? cause.message : "PIN-kod saqlanmadi.",
      );
    } finally {
      setPinBusy(false);
    }
  };

  const handleAuth = async (e: FormEvent) => {
    e.preventDefault();
    setAuthError("");
    if (authMode === "register" && password !== confirm) {
      setAuthError("Parollar bir xil bo‘lsin.");
      return;
    }
    setAuthBusy(true);
    try {
      if (authMode === "login") {
        await login(identifier.trim(), password);
      } else {
        await register({ phone: phone.trim(), password });
      }
      setIdentifier("");
      setPhone("");
      setPassword("");
      setConfirm("");
    } catch (cause) {
      setAuthError(
        cause instanceof Error ? cause.message : "Akkauntga ulanmadi.",
      );
    } finally {
      setAuthBusy(false);
    }
  };

  return (
    <div className={styles.page}>
      <header className={styles.heading}>
        <span className={styles.eyebrow}>SOZLAMALAR</span>
        <h1>Hisob va xavfsizlik</h1>
      </header>

      {/* 1. PARENT ACCOUNT */}
      <section className={styles.card}>
        <div className={styles.cardHead}>
          <ShieldCheck size={24} style={{ color: "var(--accent)" }} />
          <div>
            <h2>Ota-ona akkaunti</h2>
            <p>
              {user
                ? `Ulangan akkaunt: ${user.email ?? user.phone ?? user.name}`
                : "Natijalar barcha qurilmalarda ko‘rinishi uchun hisobingizni ulang."}
            </p>
          </div>
        </div>

        {user ? (
          <div>
            {authError && <p className={styles.error}>{authError}</p>}
            <button
              type="button"
              className={styles.logoutBtn}
              onClick={async () => {
                setAuthError("");
                try {
                  await logout();
                  navigate("/");
                } catch (cause) {
                  setAuthError(
                    cause instanceof Error
                      ? cause.message
                      : "Akkauntdan chiqib bo‘lmadi.",
                  );
                }
              }}
            >
              <LogOut size={18} />
              <span>Akkauntdan chiqish</span>
            </button>
          </div>
        ) : (
          <div style={{ display: "flex", flexDirection: "column", gap: "1rem" }}>
            {googleAvailable === true && (
              <GoogleButton onCredential={googleLogin} />
            )}

            {authError && <p className={styles.error}>{authError}</p>}

            <form onSubmit={handleAuth} style={{ display: "flex", flexDirection: "column", gap: "0.75rem" }}>
              <div style={{ display: "flex", gap: "0.5rem" }}>
                <button
                  type="button"
                  onClick={() => setAuthMode("register")}
                  style={{
                    flex: 1,
                    minHeight: 38,
                    borderRadius: 10,
                    border: "1.5px solid var(--line)",
                    background: authMode === "register" ? "var(--accent)" : "transparent",
                    color: authMode === "register" ? "#fff" : "var(--text)",
                    fontSize: "0.875rem",
                    fontWeight: 700,
                    cursor: "pointer",
                    transition: "all 0.15s ease",
                  }}
                >
                  Yangi hisob
                </button>
                <button
                  type="button"
                  onClick={() => setAuthMode("login")}
                  style={{
                    flex: 1,
                    minHeight: 38,
                    borderRadius: 10,
                    border: "1.5px solid var(--line)",
                    background: authMode === "login" ? "var(--accent)" : "transparent",
                    color: authMode === "login" ? "#fff" : "var(--text)",
                    fontSize: "0.875rem",
                    fontWeight: 700,
                    cursor: "pointer",
                    transition: "all 0.15s ease",
                  }}
                >
                  Mavjud hisob
                </button>
              </div>

              <div className={styles.field}>
                {authMode === "register" ? (
                  <>
                    <label htmlFor="settings-phone" className={styles.label}>
                      Telefon raqam
                    </label>
                    <input
                      id="settings-phone"
                      type="tel"
                      required
                      maxLength={24}
                      className={styles.input}
                      placeholder="+998 90 123 45 67"
                      value={phone}
                      onChange={(e) => setPhone(e.target.value)}
                    />
                  </>
                ) : (
                  <>
                    <label
                      htmlFor="settings-identifier"
                      className={styles.label}
                    >
                      Telefon yoki e-mail
                    </label>
                    <input
                      id="settings-identifier"
                      type="text"
                      required
                      maxLength={254}
                      className={styles.input}
                      value={identifier}
                      onChange={(e) => setIdentifier(e.target.value)}
                    />
                  </>
                )}
              </div>

              <div className={styles.field}>
                <label htmlFor="settings-pass" className={styles.label}>
                  Parol
                </label>
                <input
                  id="settings-pass"
                  type="password"
                  required
                  minLength={12}
                  className={styles.input}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                />
              </div>

              {authMode === "register" && (
                <div className={styles.field}>
                  <label htmlFor="settings-confirm" className={styles.label}>
                    Parolni qayta kiriting
                  </label>
                  <input
                    id="settings-confirm"
                    type="password"
                    required
                    minLength={12}
                    className={styles.input}
                    value={confirm}
                    onChange={(e) => setConfirm(e.target.value)}
                  />
                </div>
              )}

              <button
                type="submit"
                className={styles.addBtn}
                disabled={
                  authBusy ||
                  !(authMode === "register" ? phone : identifier) ||
                  password.length < 12
                }
              >
                <span>
                  {authBusy
                    ? "Ulanyapti…"
                    : authMode === "login"
                      ? "Kirish va ulash"
                      : "Akkaunt yaratish va ulash"}
                </span>
              </button>
            </form>
          </div>
        )}
      </section>

      {/* 2. PARENT PIN PROTECTION */}
      <section className={styles.card}>
        <div className={styles.cardHead}>
          <KeyRound size={24} style={{ color: "var(--accent)" }} />
          <div>
            <h2>Ota-onalar paneli PIN-kodi</h2>
            <p>Bolalar panelga kira olmasligi uchun 4 xonali PIN qo‘ying.</p>
          </div>
        </div>

        {pinMsg && <p className={styles.message}>{pinMsg}</p>}
        {pinError && <p className={styles.error}>{pinError}</p>}

        <form onSubmit={handleSetPin} style={{ display: "flex", flexDirection: "column", gap: "0.75rem" }}>
          <div className={styles.field}>
            <label htmlFor="pin-input" className={styles.label}>
              Yangi PIN
            </label>
            <input
              id="pin-input"
              type="password"
              inputMode="numeric"
              maxLength={4}
              required
              className={styles.input}
              placeholder="Masalan, 1234"
              value={pin}
              onChange={(e) => setPin(e.target.value)}
            />
          </div>

          <div className={styles.field}>
            <label htmlFor="pin-confirm" className={styles.label}>
              Tasdiqlang
            </label>
            <input
              id="pin-confirm"
              type="password"
              inputMode="numeric"
              maxLength={4}
              required
              className={styles.input}
              placeholder="Qayta kiriting"
              value={pinConfirm}
              onChange={(e) => setPinConfirm(e.target.value)}
            />
          </div>

          <button
            type="submit"
            className={styles.addBtn}
            disabled={pinBusy || pin.length !== 4 || pin !== pinConfirm}
          >
            <span>{pinBusy ? "Saqlanmoqda…" : "PIN-kodni saqlash"}</span>
          </button>
        </form>
      </section>
    </div>
  );
}
