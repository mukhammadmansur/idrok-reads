import { useEffect, useRef, useState } from "react";
import { api } from "../../lib/api";
import styles from "./GoogleButton.module.css";

type Identity = {
  accounts: {
    id: {
      initialize: (options: {
        client_id: string;
        nonce: string;
        callback: (response: { credential: string }) => void;
        auto_select: boolean;
        use_fedcm_for_prompt: boolean;
      }) => void;
      renderButton: (
        node: HTMLElement,
        options: Record<string, string | number>,
      ) => void;
    };
  };
};

const identity = () => (window as Window & { google?: Identity }).google;

let identityLoading: Promise<void> | null = null;

function loadIdentity() {
  if (identity()) return Promise.resolve();
  if (!identityLoading)
    identityLoading = new Promise<void>((resolve, reject) => {
      const script = document.createElement("script");
      script.src = "https://accounts.google.com/gsi/client";
      script.async = true;
      const timeout = window.setTimeout(() => {
        script.remove();
        identityLoading = null;
        reject(
          new Error("Google bilan aloqa cho‘zildi. Qayta urinib ko‘ring."),
        );
      }, 15000);
      script.onload = () => {
        clearTimeout(timeout);
        resolve();
      };
      script.onerror = () => {
        clearTimeout(timeout);
        script.remove();
        identityLoading = null;
        reject(new Error("Google hozir ochilmadi. E-mail orqali davom eting."));
      };
      document.head.append(script);
    });
  return identityLoading;
}

type AuthOptions = Awaited<ReturnType<typeof api.authOptions>>;

// One shared, cached lookup so every mount (and every parent pre-check)
// resolves instantly after the first call — no repeated flashes.
let optionsPromise: Promise<AuthOptions> | null = null;

function fetchAuthOptions() {
  if (!optionsPromise)
    optionsPromise = api.authOptions().catch((cause) => {
      optionsPromise = null;
      throw cause;
    });
  return optionsPromise;
}

/**
 * Parent screens call this BEFORE rendering <GoogleButton /> so the button is
 * either rendered stably (available) or never mounted at all (disabled) —
 * eliminating the "gray button that disappears" layout shift.
 */
export function useGoogleAvailable(): boolean | null {
  const [available, setAvailable] = useState<boolean | null>(null);
  useEffect(() => {
    let active = true;
    fetchAuthOptions()
      .then((options) => {
        if (active)
          setAvailable(Boolean(options.googleClientId && options.nonce));
      })
      .catch(() => {
        if (active) setAvailable(false);
      });
    return () => {
      active = false;
    };
  }, []);
  return available;
}

export function GoogleButton({
  onCredential,
  label = "Google orqali davom etish",
}: {
  onCredential: (credential: string) => Promise<void>;
  label?: string;
}) {
  const host = useRef<HTMLDivElement>(null);
  const callback = useRef(onCredential);
  const [state, setState] = useState<"loading" | "ready" | "busy" | "error">(
    "loading",
  );
  const [error, setError] = useState("");
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    callback.current = onCredential;
  }, [onCredential]);

  useEffect(() => {
    let active = true;
    setState("loading");
    setError("");
    host.current?.replaceChildren();
    void (async () => {
      try {
        const options = await fetchAuthOptions();
        if (!active) return;
        if (!options.googleClientId || !options.nonce) {
          // Parents pre-check with useGoogleAvailable(); this is only a
          // safety net that keeps the reserved space instead of collapsing.
          setError(
            "Google orqali kirish hozircha yoqilmagan. E-mail orqali davom eting.",
          );
          setState("error");
          return;
        }
        await loadIdentity();
        if (!active || !host.current) return;
        identity()!.accounts.id.initialize({
          client_id: options.googleClientId,
          nonce: options.nonce,
          auto_select: false,
          use_fedcm_for_prompt: false,
          callback: (result) => {
            if (!active) return;
            setError("");
            setState("busy");
            void callback
              .current(result.credential)
              .then(() => {
                if (active) setState("ready");
              })
              .catch((cause) => {
                if (active) {
                  setError(
                    cause instanceof Error
                      ? cause.message
                      : "Google orqali kirish bajarilmadi.",
                  );
                  setState("ready");
                }
              });
          },
        });
        identity()!.accounts.id.renderButton(host.current, {
          type: "standard",
          theme: "outline",
          size: "large",
          text: "continue_with",
          width: Math.min(380, host.current.clientWidth || 280),
        });
        setState("ready");
      } catch (cause) {
        if (active) {
          setError(
            cause instanceof Error ? cause.message : "Google hozir ishlamayapti.",
          );
          setState("error");
        }
      }
    })();
    return () => {
      active = false;
    };
  }, [attempt]);

  return (
    <div className={styles.wrap}>
      {/* The host always occupies its reserved height, so the rendered Google
          button can never push the layout down (zero CLS). */}
      <div
        ref={host}
        className={styles.host}
        aria-label={label}
        aria-busy={state === "loading"}
        style={
          state === "busy" ? { pointerEvents: "none", opacity: 0.5 } : undefined
        }
      />
      {state === "busy" && (
        <p className={styles.note} role="status">
          Google akkaunti tekshirilyapti…
        </p>
      )}
      {error && (
        <>
          <p className={styles.error} role="alert">
            {error}
          </p>
          <button
            type="button"
            className={styles.retry}
            onClick={() => setAttempt((value) => value + 1)}
          >
            Google orqali qayta urinish
          </button>
        </>
      )}
    </div>
  );
}
