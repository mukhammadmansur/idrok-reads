import { useCallback, useEffect, useRef, useState, type FormEvent } from "react";
import { Delete, KeyRound, ShieldCheck } from "lucide-react";
import { api, type ParentAccess } from "../../lib/api";
import { useProgress } from "../../lib/context";
import styles from "./ParentalGateModal.module.css";

interface ParentalGateModalProps {
  isOpen: boolean;
  onClose: () => void;
  onSuccess: () => void;
  parentStatus?: ParentAccess | null;
  onRefreshStatus?: () => Promise<void> | void;
}

const LOCAL_PARENT_UNLOCKED_KEY = "iqro.parent_session_unlocked.v1";
const GUEST_PIN_KEY = "iqro.guest_pin.v1";

export function isParentSessionUnlocked(): boolean {
  try {
    return sessionStorage.getItem(LOCAL_PARENT_UNLOCKED_KEY) === "true";
  } catch {
    return false;
  }
}

export function setParentSessionUnlocked(unlocked: boolean): void {
  try {
    if (unlocked) {
      sessionStorage.setItem(LOCAL_PARENT_UNLOCKED_KEY, "true");
    } else {
      sessionStorage.removeItem(LOCAL_PARENT_UNLOCKED_KEY);
    }
  } catch {
    // ignore
  }
}

function randomMathProblem() {
  const a = Math.floor(Math.random() * 5) + 4; // 4..8
  const b = Math.floor(Math.random() * 6) + 4; // 4..9
  return { a, b, answer: a * b, token: "" };
}

export function ParentalGateModal({
  isOpen,
  onClose,
  onSuccess,
  parentStatus,
  onRefreshStatus,
}: ParentalGateModalProps) {
  const { user } = useProgress();
  const [fetchedStatus, setFetchedStatus] = useState<ParentAccess | null>(null);
  const resolvedStatus = parentStatus ?? fetchedStatus;
  const guestPin = !user
    ? typeof localStorage !== "undefined"
      ? localStorage.getItem(GUEST_PIN_KEY)
      : null
    : null;
  const pinSet = Boolean(resolvedStatus?.pinSet || guestPin);
  const canUsePassword = Boolean(user && resolvedStatus?.canUsePassword);

  const [pinLength, setPinLength] = useState<4 | 6>(4);
  const [usePassword, setUsePassword] = useState(false);
  const [passwordSecret, setPasswordSecret] = useState("");
  const [digits, setDigits] = useState("");
  const [error, setError] = useState("");
  const [shaking, setShaking] = useState(false);
  const [busy, setBusy] = useState(false);
  const shakeTimer = useRef<number | undefined>(undefined);

  const [mathProblem, setMathProblem] = useState<{
    a: number;
    b: number;
    answer: number;
    token: string;
  }>(randomMathProblem);

  const loadFallbackStatus = useCallback(async () => {
    if (!user) return;
    try {
      const next = await api.parentStatus();
      setFetchedStatus(next);
    } catch {
      // handled by submit error if needed
    }
  }, [user]);

  useEffect(() => {
    return () => {
      if (shakeTimer.current) clearTimeout(shakeTimer.current);
    };
  }, []);

  useEffect(() => {
    if (isOpen && user && parentStatus === undefined) {
      void loadFallbackStatus();
    }
  }, [isOpen, user, parentStatus, loadFallbackStatus]);

  useEffect(() => {
    if (!isOpen) {
      setDigits("");
      setPasswordSecret("");
      setUsePassword(false);
      setError("");
      setShaking(false);
      return;
    }
    setDigits("");
    setError("");
  }, [isOpen]);

  useEffect(() => {
    if (!isOpen) return;
    if (resolvedStatus?.mathChallenge) {
      const { a, b, token } = resolvedStatus.mathChallenge;
      setMathProblem({ a, b, answer: a * b, token });
    } else if (!pinSet) {
      setMathProblem(randomMathProblem());
    }
  }, [isOpen, pinSet, resolvedStatus?.mathChallenge]);

  const triggerError = useCallback((msg: string) => {
    setError(msg);
    setShaking(true);
    setDigits("");
    if (shakeTimer.current) clearTimeout(shakeTimer.current);
    shakeTimer.current = window.setTimeout(() => setShaking(false), 500);
  }, []);

  const refreshChallenge = useCallback(async () => {
    if (!user) {
      setMathProblem(randomMathProblem());
      return;
    }
    if (onRefreshStatus) {
      await onRefreshStatus();
    } else {
      await loadFallbackStatus();
    }
  }, [user, onRefreshStatus, loadFallbackStatus]);

  const handleVerify = useCallback(
    async (code: string) => {
      if (busy) return;
      setBusy(true);

      if (pinSet) {
        if (guestPin) {
          if (code === guestPin) {
            setParentSessionUnlocked(true);
            setBusy(false);
            onSuccess();
          } else {
            setBusy(false);
            triggerError("PIN-kod noto‘g‘ri, qayta urinib ko‘ring.");
          }
        } else {
          try {
            await api.parentUnlock("pin", code);
            setParentSessionUnlocked(true);
            onSuccess();
          } catch (cause) {
            triggerError(
              cause instanceof Error && cause.message
                ? cause.message
                : "PIN-kod noto‘g‘ri, qayta urinib ko‘ring.",
            );
          } finally {
            setBusy(false);
          }
        }
      } else {
        if (parseInt(code, 10) === mathProblem.answer) {
          try {
            if (user) {
              const secret = mathProblem.token
                ? `${mathProblem.token}:${code}`
                : code;
              await api.parentUnlock("math", secret);
            }
            setParentSessionUnlocked(true);
            onSuccess();
          } catch (cause) {
            triggerError(
              cause instanceof Error ? cause.message : "Xatolik yuz berdi.",
            );
            await refreshChallenge();
          } finally {
            setBusy(false);
          }
        } else {
          setBusy(false);
          triggerError("Noto‘g‘ri javob, qayta hisoblab ko‘ring.");
          await refreshChallenge();
        }
      }
    },
    [
      busy,
      pinSet,
      guestPin,
      onSuccess,
      triggerError,
      mathProblem,
      user,
      refreshChallenge,
    ],
  );

  const handlePasswordUnlock = async (event: FormEvent) => {
    event.preventDefault();
    if (!passwordSecret || busy) return;
    setBusy(true);
    setError("");
    try {
      await api.parentUnlock("password", passwordSecret);
      setParentSessionUnlocked(true);
      setPasswordSecret("");
      onSuccess();
    } catch (cause) {
      triggerError(
        cause instanceof Error ? cause.message : "Parol noto‘g‘ri.",
      );
      setPasswordSecret("");
    } finally {
      setBusy(false);
    }
  };

  const handleKeyClick = useCallback(
    (num: string) => {
      if (busy) return;
      setError("");

      if (pinSet) {
        if (digits.length >= pinLength) return;
        const next = digits + num;
        setDigits(next);
        if (next.length === pinLength) {
          void handleVerify(next);
        }
      } else {
        const expectedLen = mathProblem.answer.toString().length;
        if (digits.length >= expectedLen + 1) return;
        const next = digits + num;
        setDigits(next);
        if (next.length === expectedLen) {
          void handleVerify(next);
        }
      }
    },
    [busy, pinSet, digits, pinLength, mathProblem.answer, handleVerify],
  );

  const handleBackspace = useCallback(() => {
    if (busy) return;
    setDigits((prev) => prev.slice(0, -1));
    setError("");
  }, [busy]);

  useEffect(() => {
    if (!isOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.preventDefault();
        onClose();
        return;
      }
      if (usePassword) return;
      if (e.key >= "0" && e.key <= "9") {
        e.preventDefault();
        handleKeyClick(e.key);
      } else if (e.key === "Backspace") {
        e.preventDefault();
        handleBackspace();
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [isOpen, usePassword, handleKeyClick, handleBackspace, onClose]);

  if (!isOpen) return null;

  return (
    <div
      className={styles.backdrop}
      role="dialog"
      aria-modal="true"
      aria-labelledby="parent-gate-title"
    >
      <div className={`${styles.card} ${shaking ? styles.shake : ""}`}>
        <div className={styles.iconWrap}>
          {usePassword ? <KeyRound size={32} /> : <ShieldCheck size={32} />}
        </div>

        <div>
          <h2 id="parent-gate-title" className={styles.title}>
            Ota-onalar paneli
          </h2>
          <p className={styles.subtitle}>
            {usePassword
              ? "Davom etish uchun akkaunt parolini kiriting"
              : pinSet
                ? `Davom etish uchun ${pinLength} xonali PIN-kodni kiriting`
                : "Kattalar uchun oddiy hisob-kitob"}
          </p>
        </div>

        {usePassword ? (
          <form
            className={styles.passwordForm}
            onSubmit={(event) => void handlePasswordUnlock(event)}
          >
            <label htmlFor="gate-parent-password" className="sr-only">
              Akkaunt paroli
            </label>
            <input
              id="gate-parent-password"
              type="password"
              autoComplete="current-password"
              className={styles.passwordInput}
              placeholder="Akkaunt paroli"
              value={passwordSecret}
              onChange={(event) => setPasswordSecret(event.target.value)}
              disabled={busy}
              autoFocus
              required
            />
            <p className={styles.error} role="alert">
              {error}
            </p>
            <button
              type="submit"
              className={styles.unlockBtn}
              disabled={busy || !passwordSecret}
            >
              {busy ? "Tekshirilmoqda…" : "Panelni ochish"}
            </button>
          </form>
        ) : (
          <>
            {pinSet ? (
              <div className={styles.dotsRow} role="status" aria-label="PIN kodi">
                {Array.from({ length: pinLength }, (_, idx) => (
                  <span
                    key={idx}
                    className={`${styles.dot} ${idx < digits.length ? styles.dotFilled : ""}`}
                  />
                ))}
              </div>
            ) : (
              <div className={styles.mathQuestion}>
                {mathProblem.a} × {mathProblem.b} = {digits || "?"}
              </div>
            )}

            <p className={styles.error} role="alert">
              {error}
            </p>

            <div className={styles.keypad}>
              {[1, 2, 3, 4, 5, 6, 7, 8, 9].map((n) => (
                <button
                  key={n}
                  type="button"
                  className={styles.keyBtn}
                  onClick={() => handleKeyClick(String(n))}
                  disabled={busy}
                >
                  {n}
                </button>
              ))}
              <button
                type="button"
                className={`${styles.keyBtn} ${styles.keyAction}`}
                onClick={() => setDigits("")}
                disabled={busy || !digits}
                aria-label="Tozalash"
              >
                C
              </button>
              <button
                type="button"
                className={styles.keyBtn}
                onClick={() => handleKeyClick("0")}
                disabled={busy}
              >
                0
              </button>
              <button
                type="button"
                className={`${styles.keyBtn} ${styles.keyAction}`}
                onClick={handleBackspace}
                disabled={busy || !digits}
                aria-label="Bitta o‘chirish"
              >
                <Delete size={22} />
              </button>
            </div>
          </>
        )}

        <div className={styles.footerActions}>
          {pinSet && !guestPin && (
            <div className={styles.modeSwitches}>
              {!usePassword && (
                <button
                  type="button"
                  className={styles.forgotLink}
                  onClick={() => {
                    setPinLength((prev) => (prev === 4 ? 6 : 4));
                    setDigits("");
                    setError("");
                  }}
                >
                  {pinLength === 4
                    ? "6 xonali kod kiritish"
                    : "4 xonali kod kiritish"}
                </button>
              )}
              {canUsePassword && (
                <button
                  type="button"
                  className={styles.forgotLink}
                  onClick={() => {
                    setUsePassword((prev) => !prev);
                    setDigits("");
                    setPasswordSecret("");
                    setError("");
                  }}
                >
                  {usePassword ? "PIN-kod bilan ochish" : "Parol bilan ochish"}
                </button>
              )}
            </div>
          )}
          <button type="button" className={styles.cancelBtn} onClick={onClose}>
            Orqaga
          </button>
        </div>
      </div>
    </div>
  );
}
