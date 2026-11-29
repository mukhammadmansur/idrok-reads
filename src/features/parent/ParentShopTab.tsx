import { useCallback, useEffect, useState } from "react";
import { createPortal } from "react-dom";
import { Link } from "react-router-dom";
import {
  BookOpenCheck,
  CalendarClock,
  Check,
  CreditCard,
  Gem,
  LineChart,
  Send,
  ShieldCheck,
  ShoppingBag,
  Sparkles,
  UserRound,
  Users,
  X,
} from "lucide-react";
import { api, type PricingPlan } from "../../lib/api";
import { useProgress } from "../../lib/context";
import { stories, themes } from "../../content";
import { isPremiumStory } from "../../content/premium";
import { ThemeGlyph } from "../theme/ThemeGlyph";
import styles from "./ParentShopTab.module.css";

const perks = [
  { icon: BookOpenCheck, label: "Premium kitoblar" },
  { icon: Gem, label: "Sehrli olamlar" },
  { icon: Send, label: "Telegram hisobot" },
  { icon: LineChart, label: "To‘liq hisobot" },
];

const planFeatures: Record<string, string[]> = {
  oilaviy: ["1 oylik hisobot", "Barcha oddiy kitoblar", "Premium’siz boshlash"],
  "premium-oila": [
    "Premium kitoblar va olamlar",
    "Butun davr hisoboti",
    "Telegramga haftalik hisobot",
  ],
  vip: [
    "Premium’dagi hamma narsa",
    "Pullik kitoblar avtomatik ochiladi",
    "Yangi mavzular birinchi bo‘lib",
    "Yillik to‘lov — eng tejamkor",
  ],
};

type ShopItem = {
  kind: "story" | "theme";
  key: string;
  name: string;
  price: number;
};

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
  const {
    user,
    children,
    subscription,
    premium,
    vip,
    ownedStories,
    ownedThemes,
    purchase,
    purchaseItem,
    setToast,
  } = useProgress();
  const [tab, setTab] = useState<"plans" | "store">("plans");
  const [plans, setPlans] = useState<PricingPlan[] | null>(null);
  const [error, setError] = useState("");
  const [confirmPlan, setConfirmPlan] = useState<PricingPlan | null>(null);
  const [confirmItem, setConfirmItem] = useState<ShopItem | null>(null);
  const [busy, setBusy] = useState(false);
  const [success, setSuccess] = useState<{ title: string; body: string } | null>(
    null,
  );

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
      setSuccess({
        title: "Premium ochildi!",
        body: `«${confirmPlan.name}» faollashdi. Endi barcha premium qismlar shu hisobga ochiq.`,
      });
      setConfirmPlan(null);
      setToast("Obuna faollashdi — premium ochildi! 🎉");
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Xarid amalga oshmadi.");
    } finally {
      setBusy(false);
    }
  };

  const confirmItemPurchase = async () => {
    if (!confirmItem || busy) return;
    setBusy(true);
    setError("");
    try {
      await purchaseItem(confirmItem.kind, confirmItem.key);
      setSuccess({
        title: "Xarid ochildi!",
        body: `«${confirmItem.name}» endi oilangizga doimiy ochiq.`,
      });
      setToast(`«${confirmItem.name}» ochildi! 🎉`);
      setConfirmItem(null);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Xarid amalga oshmadi.");
    } finally {
      setBusy(false);
    }
  };

  const shopBooks = stories.filter(isPremiumStory);
  const shopThemes = themes.filter((theme) => theme.premium);

  return (
    <div className={styles.page}>
      <header className={styles.heading}>
        <h1>Obuna va do‘kon</h1>
        <p>Tarifni tanlang yoki bitta kitobni alohida sotib oling.</p>
      </header>

      <div className={styles.tabs} role="tablist" aria-label="Bo‘limlar">
        <button
          type="button"
          role="tab"
          aria-selected={tab === "plans"}
          className={tab === "plans" ? styles.tabActive : ""}
          onClick={() => setTab("plans")}
        >
          <Sparkles size={16} />
          Obunalar
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={tab === "store"}
          className={tab === "store" ? styles.tabActive : ""}
          onClick={() => setTab("store")}
        >
          <ShoppingBag size={16} />
          Do‘kon
        </button>
      </div>

      {error && (
        <section className={styles.loadError} role="alert">
          <p>{error}</p>
          <button type="button" onClick={() => void loadPlans()}>
            Qayta urinish
          </button>
        </section>
      )}

      {tab === "plans" ? (
        <>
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
                <Check size={14} /> Ochiq
              </span>
            </section>
          )}

          <div className={styles.plans}>
            {plans === null && !error
              ? [0, 1, 2].map((key) => (
                  <article key={key} className={styles.plan}>
                    <h2>Yuklanmoqda…</h2>
                    <p className={styles.price}>
                      <small>—</small>
                    </p>
                  </article>
                ))
              : plans?.map((plan, index) => {
                  const current = subscription?.plan === plan.slug;
                  const yearly = plan.period === "/yil";
                  const monthly = Math.round(plan.price / 12 / 1000) * 1000;
                  return (
                    <article
                      key={plan.slug}
                      style={{ "--i": index } as React.CSSProperties}
                      className={`${styles.plan} ${plan.featured ? styles.planFeatured : ""} ${styles.planEnter}`}
                    >
                      {(plan.featured || plan.slug === "vip") && (
                        <span
                          className={`${styles.planBadge} ${plan.slug === "vip" ? styles.planBadgeVip : ""}`}
                        >
                          <Gem size={13} />
                          {plan.featured ? "Tavsiya" : "Eng to‘liq"}
                        </span>
                      )}
                      <h2>{plan.name}</h2>
                      <p className={styles.price}>
                        {formatPrice(plan.price)} so‘m
                        <small>{plan.period}</small>
                      </p>
                      {yearly && (
                        <p className={styles.priceNote}>
                          ≈ {formatPrice(monthly)} so‘m/oy
                        </p>
                      )}
                      <p className={styles.childrenTag}>
                        <Users size={14} />
                        {childrenLabel(plan)}
                      </p>
                      <ul className={styles.planFeatures}>
                        {(planFeatures[plan.slug] ?? [plan.note]).map(
                          (feature) => (
                            <li key={feature}>
                              <Check size={15} />
                              {feature}
                            </li>
                          ),
                        )}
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
                            <Sparkles size={16} /> Tanlash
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
                      Ota-ona hisobi: <b>{user.email}</b> ·{" "}
                      {children.length || 1} ta farzand profili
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
                  Hozircha demo: to‘lov olinmaydi, tarif darhol faollashadi.
                  Payme va Click tez orada.
                </p>
              </div>
            </div>
          </section>
        </>
      ) : (
        <>
          <p className={styles.storeIntro}>
            Bitta kitob yoki olamni obunasiz sotib oling — doimiy ochiladi.
            Xarid ota-ona hisobiga bog‘lanadi.
          </p>

          {!user && (
            <p className={styles.guestNote}>
              Xarid qilish uchun{" "}
              <Link to="/parent/settings">hisobingizni ulang</Link>.
            </p>
          )}

          <section className={styles.storeBlock}>
            <h2>Kitoblar</h2>
            <div className={styles.storeGrid}>
              {shopBooks.map((story) => {
                const owned = ownedStories.includes(story.id);
                const covered = premium;
                const price = story.price ?? 19000;
                return (
                  <article key={story.id} className={styles.itemCard}>
                    <img src={story.cover} alt="" loading="lazy" />
                    <div className={styles.itemInfo}>
                      <h3>{story.title}</h3>
                      <p>{story.subtitle}</p>
                    </div>
                    <div className={styles.itemBuy}>
                      {owned ? (
                        <span className={styles.chipOwned}>
                          <Check size={13} /> Sotib olingan
                        </span>
                      ) : covered ? (
                        <span className={styles.chipCovered}>
                          <ShieldCheck size={13} /> Obunada ochiq
                        </span>
                      ) : (
                        <button
                          type="button"
                          disabled={!user}
                          onClick={() =>
                            setConfirmItem({
                              kind: "story",
                              key: story.id,
                              name: story.title,
                              price,
                            })
                          }
                        >
                          {formatPrice(price)} so‘m
                        </button>
                      )}
                    </div>
                  </article>
                );
              })}
            </div>
          </section>

          <section className={styles.storeBlock}>
            <h2>Olamlar</h2>
            <div className={styles.storeGrid}>
              {shopThemes.map((theme) => {
                const owned = ownedThemes.includes(theme.id);
                const covered = premium;
                const price = 9000;
                return (
                  <article key={theme.id} className={styles.itemCard}>
                    <span className={styles.themeIcon}>
                      <ThemeGlyph theme={theme.id} size={26} />
                    </span>
                    <div className={styles.itemInfo}>
                      <h3>{theme.name}</h3>
                      <p>{theme.short} olam</p>
                    </div>
                    <div className={styles.itemBuy}>
                      {owned ? (
                        <span className={styles.chipOwned}>
                          <Check size={13} /> Sotib olingan
                        </span>
                      ) : covered ? (
                        <span className={styles.chipCovered}>
                          <ShieldCheck size={13} /> Obunada ochiq
                        </span>
                      ) : (
                        <button
                          type="button"
                          disabled={!user}
                          onClick={() =>
                            setConfirmItem({
                              kind: "theme",
                              key: theme.id,
                              name: theme.name,
                              price,
                            })
                          }
                        >
                          {formatPrice(price)} so‘m
                        </button>
                      )}
                    </div>
                  </article>
                );
              })}
            </div>
          </section>

          {vip && (
            <p className={styles.vipNote}>
              <Gem size={15} /> VIP tarifingiz barcha pullik kitob va olamlarni
              o‘zi ochadi.
            </p>
          )}
        </>
      )}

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
                {childrenLabel(confirmPlan)} · imkoniyatlar darhol ochiladi
              </p>
              <button
                type="button"
                className={styles.buyBtn}
                disabled={busy}
                onClick={() => void confirmPurchase()}
              >
                {busy ? "Rasmiylashtirilmoqda…" : "Ha, faollashtirish"}
              </button>
              <p className={styles.confirmDemo}>Demo: to‘lov olinmaydi</p>
            </div>
          </div>,
          document.body,
        )}

      {confirmItem &&
        createPortal(
          <div
            className={styles.confirmBackdrop}
            role="dialog"
            aria-modal="true"
            onClick={() => !busy && setConfirmItem(null)}
          >
            <div
              className={styles.confirmCard}
              onClick={(event) => event.stopPropagation()}
            >
              <button
                type="button"
                className={styles.confirmClose}
                onClick={() => setConfirmItem(null)}
                aria-label="Yopish"
              >
                <X size={16} />
              </button>
              <h2>Xaridni tasdiqlang</h2>
              <p className={styles.confirmPlanName}>{confirmItem.name}</p>
              <p className={styles.confirmPrice}>
                {formatPrice(confirmItem.price)} so‘m
              </p>
              <p className={styles.confirmHint}>
                <Check size={14} /> Doimiy ochiladi · hisobingizga bog‘lanadi
              </p>
              <button
                type="button"
                className={styles.buyBtn}
                disabled={busy}
                onClick={() => void confirmItemPurchase()}
              >
                {busy ? "Rasmiylashtirilmoqda…" : "Ha, sotib olish"}
              </button>
              <p className={styles.confirmDemo}>Demo: to‘lov olinmaydi</p>
            </div>
          </div>,
          document.body,
        )}

      {success &&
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
              <h2>{success.title}</h2>
              <p>{success.body}</p>
              <button
                type="button"
                className={styles.buyBtn}
                onClick={() => setSuccess(null)}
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