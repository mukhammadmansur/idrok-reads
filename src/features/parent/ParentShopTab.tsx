import { useCallback, useEffect, useState } from "react";
import { createPortal } from "react-dom";
import {
  BookOpenCheck,
  BrainCircuit,
  CalendarClock,
  Check,
  CreditCard,
  Gem,
  LineChart,
  ShieldCheck,
  Sparkles,
  UserRound,
  Users,
  X,
} from "lucide-react";
import { api, type PricingPlan } from "../../lib/api";
import { useProgress } from "../../lib/context";
import styles from "./ParentShopTab.module.css";

const perks = [
  { icon: BookOpenCheck, label: "Premium kitoblar" },
  { icon: Gem, label: "Sehrli olamlar" },
  { icon: BrainCircuit, label: "AI murabbiy" },
  { icon: LineChart, label: "To‘liq hisobot" },
];

const features: Record<string, string[]> = {
  oilaviy: ["Barcha premium kitoblar", "Sehrli olamlar", "To‘liq hisobot"],
  "premium-oila": [
    "Barcha premium kitoblar",
    "Barcha sehrli olamlar",
    "AI murabbiy va hisobot",
  ],
};

function planFeatures(plan: PricingPlan) {
  return features[plan.slug] ?? [plan.note];
}

function formatPrice(value: number) {
  return value.toString().replace(/\B(?=(\d{3})+(?!\d))/g, " ");
}

function childrenLabel(plan: PricingPlan) {
  if (plan.maxChildren === null) return "Cheksiz farzand";
  if (plan.maxChildren === 1) return "1 farzand";
  return `${plan.maxChildren} farzand`;
}

const months = [
  "yanvar",
  "fevral",
  "mart",
  "aprel",
  "may",
  "iyun",
  "iyul",
  "avgust",
  "sentabr",
  "oktabr",
  "noyabr",
  "dekabr",
];

function formatDate(isoValue: string) {
  const date = new Date(isoValue);
  return `${date.getDate()} ${months[date.getMonth()]} ${date.getFullYear()}`;
}

export function ParentShopTab() {
  const { user, children, subscription, purchase, setToast } = useProgress();
  const [plans, setPlans] = useState<PricingPlan[] | null>(null);
  const [error, setError] = useState("");
  const [confirmPlan, setConfirmPlan] = useState<PricingPlan | null>(null);
  const [busy, setBusy] = useState(false);
  const [successPlan, setSuccessPlan] = useState<string | null>(null);

  const loadPlans = useCallback(async () => {
    setError("");
    setPlans(null);
    try {
      const result = await api.pricing();
      setPlans(result.plans);
    } catch (cause) {
      setError(
        cause instanceof Error ? cause.message : "Tariflar yuklanmadi.",
      );
    }
  }, []);

  useEffect(() => {
    void loadPlans();
  }, [loadPlans]);

  const confirmPurchase = async () => {
    if (!confirmPlan || busy) return;
    setBusy(true);
    setError("");
    try {
      await purchase(confirmPlan.slug);
      setSuccessPlan(confirmPlan.name);
      setConfirmPlan(null);
      setToast("Obuna faollashdi — premium ochildi! 🎉");
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Xarid amalga oshmadi.");
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className={styles.page}>
      <header className={styles.heading}>
        <h1>Bitta obuna — butun oila uchun</h1>
        <p>Barcha premium kitoblar va sehrli olamlar shu hisobga ochiladi.</p>
      </header>

      <ul className={styles.perks} aria-label="Obunaga nimalar kiradi">
        {perks.map((perk) => (
          <li key={perk.label}>
            <perk.icon size={17} />
            {perk.label}
          </li>
        ))}
      </ul>

      {subscription && (
        <section className={styles.currentPlan}>
          <ShieldCheck size={22} />
          <div>
            <strong>{subscription.planName} faol</strong>
            <p>
              <CalendarClock size={14} />
              {formatDate(subscription.expiresAt)} gacha
            </p>
          </div>
          <span className={styles.currentBadge}>
            <Check size={14} /> Premium ochiq
          </span>
        </section>
      )}

      {error && (
        <section className={styles.loadError} role="alert">
          <p>{error}</p>
          <button type="button" onClick={() => void loadPlans()}>
            Qayta urinish
          </button>
        </section>
      )}

      <div className={styles.plans}>
        {plans === null && !error
          ? [0, 1].map((key) => (
              <article key={key} className={styles.plan}>
                <h2>Yuklanmoqda…</h2>
                <p className={styles.price}>
                  <small>—</small>
                </p>
              </article>
            ))
          : plans?.map((plan, index) => {
              const current = subscription?.plan === plan.slug;
              return (
                <article
                  key={plan.slug}
                  style={{ "--i": index } as React.CSSProperties}
                  className={`${styles.plan} ${plan.featured ? styles.planFeatured : ""} ${styles.planEnter}`}
                >
                  {plan.featured && (
                    <span className={styles.planBadge}>
                      <Gem size={13} />
                      Tavsiya
                    </span>
                  )}
                  <h2>{plan.name}</h2>
                  <p className={styles.price}>
                    {formatPrice(plan.price)} so‘m
                    <small>{plan.period}</small>
                  </p>
                  <p className={styles.childrenTag}>
                    <Users size={14} />
                    {childrenLabel(plan)}
                  </p>
                  <ul className={styles.planFeatures}>
                    {planFeatures(plan).map((feature) => (
                      <li key={feature}>
                        <Check size={15} />
                        {feature}
                      </li>
                    ))}
                  </ul>
                  <button
                    type="button"
                    className={styles.buyBtn}
                    disabled={current}
                    onClick={() => setConfirmPlan(plan)}
                  >
                    {current ? (
                      <>
                        <Check size={16} /> Faol obuna
                      </>
                    ) : (
                      <>
                        <Sparkles size={16} /> Sotib olish
                      </>
                    )}
                  </button>
                </article>
              );
            })}
      </div>

      <section className={styles.info}>
        <div className={styles.infoRow}>
          <UserRound size={20} />
          <div>
            <strong>Kimga bog‘lanadi?</strong>
            <p>
              {user ? (
                <>
                  Ota-ona hisobi: <b>{user.email}</b> · {children.length || 1} ta
                  farzand profili
                </>
              ) : (
                <>
                  Ota-ona hisobingizga bog‘lanadi. Hisobni «Sozlamalar»da
                  ulashingiz mumkin.
                </>
              )}
            </p>
          </div>
        </div>
        <div className={styles.infoRow}>
          <CreditCard size={20} />
          <div>
            <strong>To‘lov</strong>
            <p>
              Hozircha demo rejim: tarifni tanlasangiz obuna darhol faollashadi,
              to‘lov olinmaydi. Payme va Click tez orada.
            </p>
          </div>
        </div>
      </section>

      {confirmPlan &&
        createPortal(
          <div
            className={styles.confirmBackdrop}
            role="dialog"
            aria-modal="true"
            onClick={() => !busy && setConfirmPlan(null)}
          >
            <div
              className={styles.confirmCard}
              onClick={(event) => event.stopPropagation()}
            >
              <button
                type="button"
                className={styles.confirmClose}
                onClick={() => setConfirmPlan(null)}
                aria-label="Yopish"
              >
                <X size={16} />
              </button>
              <h2>Obunani tasdiqlang</h2>
              <p className={styles.confirmPlanName}>{confirmPlan.name}</p>
              <p className={styles.confirmPrice}>
                {formatPrice(confirmPlan.price)} so‘m {confirmPlan.period}
              </p>
              <p className={styles.confirmHint}>
                <Users size={14} />
                {childrenLabel(confirmPlan)} · premium kitoblar va sehrli
                olamlar darhol ochiladi
              </p>
              <button
                type="button"
                className={styles.buyBtn}
                disabled={busy}
                onClick={() => void confirmPurchase()}
              >
                {busy ? "Rasmiylashtirilmoqda…" : "Ha, faollashtirish"}
              </button>
              <p className={styles.confirmDemo}>
                Demo: to‘lov olinmaydi
              </p>
            </div>
          </div>,
          document.body,
        )}

      {successPlan &&
        createPortal(
          <div className={styles.successOverlay}>
            <div className={styles.successCard}>
              <span className={styles.confetti} aria-hidden="true">
                {Array.from({ length: 14 }).map((_, index) => (
                  <i key={index} style={{ "--c": index } as React.CSSProperties} />
                ))}
              </span>
              <span className={styles.successCheck}>
                <Check size={40} strokeWidth={3} />
              </span>
              <h2>Premium ochildi!</h2>
              <p>
                «{successPlan}» faollashdi. Premium kitoblar va sehrli olamlar
                endi barcha farzandlarga ochiq.
              </p>
              <button
                type="button"
                className={styles.buyBtn}
                onClick={() => setSuccessPlan(null)}
              >
                Ajoyib!
              </button>
            </div>
          </div>,
          document.body,
        )}
    </div>
  );
}