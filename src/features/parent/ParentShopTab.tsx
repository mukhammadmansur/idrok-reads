import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type FormEvent,
} from "react";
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
import {
  applyWorldPrices,
  isPremiumStory,
  isPremiumTheme,
  STORY_SHOP_PRICE,
  themeShopPrice,
} from "../../content/premium";
import { ThemeGlyph } from "../theme/ThemeGlyph";
import { ShimmerImage } from "../../design-system/ShimmerImage";
import styles from "./ParentShopTab.module.css";

const perks = [
  { icon: BookOpenCheck, label: "Premium kitoblar" },
  { icon: Gem, label: "Sehrli olamlar" },
  { icon: Send, label: "Telegram hisobot" },
  { icon: LineChart, label: "To‘liq hisobot" },
];

const planFeatures: Record<string, string[]> = {
  oilaviy: [
    "Barcha oddiy hikoyalar",
    "30 kunlik o‘qish hisoboti",
    "1 ta farzand profili",
  ],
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
  } = useProgress();
  const [tab, setTab] = useState<"plans" | "store">("plans");
  const [plans, setPlans] = useState<PricingPlan[] | null>(null);
  const [error, setError] = useState("");
  const [confirmItem, setConfirmItem] = useState<ShopItem | null>(null);
  const [name, setName] = useState("");
  const [contact, setContact] = useState("");
  const [planSlug, setPlanSlug] = useState("");
  const [note, setNote] = useState("");
  const [requestBusy, setRequestBusy] = useState(false);
  const [requestError, setRequestError] = useState("");
  const [requestSent, setRequestSent] = useState(false);
  const formRef = useRef<HTMLFormElement | null>(null);
  const selectRef = useRef<HTMLSelectElement | null>(null);

  // The account hydrates asynchronously: fill the blanks once it arrives
  // without overwriting what the parent already typed.
  useEffect(() => {
    setName((current) => current || (user?.name ?? ""));
    setContact((current) => current || (user?.phone ?? ""));
  }, [user?.name, user?.phone]);

  // "Tanlash" no longer opens a modal: it preselects the plan in the always
  // visible form and brings the form into view.
  const selectPlan = (plan: PricingPlan) => {
    setPlanSlug(plan.slug);
    formRef.current?.scrollIntoView({ behavior: "smooth", block: "center" });
    selectRef.current?.focus({ preventScroll: true });
  };

  const submitRequest = async (event: FormEvent) => {
    event.preventDefault();
    if (requestBusy || requestSent || !contact.trim()) return;
    setRequestBusy(true);
    setRequestError("");
    try {
      await api.subscribeRequest({
        plan: planSlug,
        name: name.trim(),
        contact: contact.trim(),
        note: note.trim(),
      });
      setRequestSent(true);
    } catch (cause) {
      setRequestError(
        cause instanceof Error ? cause.message : "Ariza yuborilmadi.",
      );
    } finally {
      setRequestBusy(false);
    }
  };

  const loadPlans = useCallback(async () => {
    setError("");
    setPlans(null);
    try {
      const result = await api.pricing();
      // Prices live in the database, so the world cards and the locks follow
      // whatever staff saved last, not what was bundled at build time.
      applyWorldPrices(result.themes ?? []);
      setPlans(result.plans);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Tariflar yuklanmadi.");
    }
  }, []);

  useEffect(() => {
    void loadPlans();
  }, [loadPlans]);

  const shopBooks = stories.filter(isPremiumStory);
  const shopThemes = themes.filter((theme) => isPremiumTheme(theme.id));
  const paidPlans = (plans ?? []).filter((plan) => plan.price > 0);

  return (
    <div className={`${styles.page} ${tab === "plans" ? styles.pageWide : ""}`}>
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

          <div className={styles.shopLayout}>
            <div className={styles.plans}>
              {plans === null && !error
                ? [0, 1, 2].map((key) => (
                    <article
                      key={key}
                      className={`${styles.plan} ${styles.planSkeleton}`}
                      aria-hidden="true"
                    >
                      <span
                        className={styles.skLine}
                        style={{ width: "52%" }}
                      />
                      <span
                        className={styles.skLine}
                        style={{ width: "68%", height: 32 }}
                      />
                      <span
                        className={styles.skLine}
                        style={{ width: "86%" }}
                      />
                      <span
                        className={styles.skLine}
                        style={{ width: "74%" }}
                      />
                      <span
                        className={styles.skLine}
                        style={{ width: "62%" }}
                      />
                      <span
                        className={styles.skLine}
                        style={{ width: "100%", height: 44, marginTop: "auto" }}
                      />
                    </article>
                  ))
                : plans?.map((plan, index) => {
                    const current = subscription?.plan === plan.slug;
                    const selected =
                      planSlug === plan.slug && plan.price > 0 && !current;
                    const yearly = plan.period === "/yil";
                    const monthly = Math.round(plan.price / 12 / 1000) * 1000;
                    return (
                      <article
                        key={plan.slug}
                        style={{ "--i": index } as React.CSSProperties}
                        className={`${styles.plan} ${plan.featured ? styles.planFeatured : ""} ${selected ? styles.planSelected : ""} ${styles.planEnter}`}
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
                          {plan.price === 0
                            ? "Bepul"
                            : `${formatPrice(plan.price)} so‘m`}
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
                          {(plan.features?.length
                            ? plan.features
                            : (planFeatures[plan.slug] ?? [plan.note])
                          ).map((feature) => (
                            <li key={feature}>
                              <Check size={15} />
                              {feature}
                            </li>
                          ))}
                        </ul>
                        <button
                          type="button"
                          className={styles.buyBtn}
                          disabled={current || plan.price === 0}
                          aria-pressed={selected}
                          onClick={() => selectPlan(plan)}
                        >
                          {current ? (
                            <>
                              <Check size={16} /> Faol obuna
                            </>
                          ) : plan.price === 0 ? (
                            <>
                              <Check size={16} />{" "}
                              {subscription
                                ? "Bepul — har doim"
                                : "Hozirgi tarif"}
                            </>
                          ) : selected ? (
                            <>
                              <Check size={16} /> Tanlandi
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

            <section
              className={styles.requestCard}
              aria-labelledby="request-title"
            >
              <h2 id="request-title">Ariza qoldirish</h2>
              <p className={styles.requestLead}>
                Tarifni tanlang yoki maslahat so‘rang — admin siz bilan
                bog‘lanib, to‘lovni rasmiylashtiradi va obunani ochadi.
              </p>
              {requestSent && (
                <p className={styles.requestSuccess} role="status">
                  <Check size={16} /> Arizangiz qabul qilindi, admin tez orada
                  bog‘lanadi.
                </p>
              )}
              <form
                ref={formRef}
                className={styles.requestForm}
                onSubmit={(event) => void submitRequest(event)}
              >
                <label htmlFor="request-name">
                  Ism <span className={styles.optional}>(ixtiyoriy)</span>
                </label>
                <input
                  id="request-name"
                  type="text"
                  maxLength={120}
                  placeholder="Ismingiz"
                  value={name}
                  disabled={requestSent}
                  onChange={(event) => setName(event.target.value)}
                />
                <label htmlFor="request-contact">Telefon raqam</label>
                <input
                  id="request-contact"
                  type="tel"
                  required
                  maxLength={120}
                  placeholder="+998 90 123 45 67"
                  value={contact}
                  disabled={requestSent}
                  onChange={(event) => setContact(event.target.value)}
                />
                <label htmlFor="request-plan">
                  Tarif <span className={styles.optional}>(ixtiyoriy)</span>
                </label>
                <select
                  id="request-plan"
                  ref={selectRef}
                  value={planSlug}
                  disabled={requestSent}
                  onChange={(event) => setPlanSlug(event.target.value)}
                >
                  <option value="">Maslahat kerak</option>
                  {paidPlans.map((plan) => (
                    <option key={plan.slug} value={plan.slug}>
                      {plan.name} — {formatPrice(plan.price)} so‘m {plan.period}
                    </option>
                  ))}
                </select>
                <label htmlFor="request-note">
                  Izoh yoki savol{" "}
                  <span className={styles.optional}>(ixtiyoriy)</span>
                </label>
                <textarea
                  id="request-note"
                  maxLength={500}
                  rows={3}
                  placeholder="Masalan: to‘lovni naqd qilaman"
                  value={note}
                  disabled={requestSent}
                  onChange={(event) => setNote(event.target.value)}
                />
                {(planSlug === "premium-oila" || planSlug === "vip") &&
                  user &&
                  !user.email && (
                    <p className={styles.requestHint}>
                      Tavsiya: katta tariflar uchun hisobingizga e-mail
                      qo‘shsangiz, parolni tiklash osonroq bo‘ladi («Sozlamalar»
                      orqali).
                    </p>
                  )}
                <button
                  type="submit"
                  className={styles.buyBtn}
                  disabled={
                    requestBusy || requestSent || !user || !contact.trim()
                  }
                >
                  <Send size={16} />
                  {requestSent
                    ? "Yuborildi"
                    : requestBusy
                      ? "Yuborilmoqda…"
                      : "Ariza yuborish"}
                </button>
                {requestError && (
                  <p className={styles.requestError} role="alert">
                    {requestError}
                  </p>
                )}
                {!user && (
                  <p className={styles.requestHint}>
                    Ariza yuborish uchun{" "}
                    <Link to="/parent/settings">hisobingizni ulang</Link>.
                  </p>
                )}
              </form>
              <p className={styles.telegramNote}>
                Yoki to‘g‘ridan-to‘g‘ri{" "}
                <a
                  href="https://t.me/idrok_admin"
                  target="_blank"
                  rel="noreferrer"
                >
                  @idrok_admin
                </a>{" "}
                ga yozishingiz mumkin.
              </p>
            </section>
          </div>

          <section className={styles.info}>
            <div className={styles.infoRow}>
              <UserRound size={20} />
              <div>
                <strong>Kimga bog‘lanadi?</strong>
                <p>
                  {user ? (
                    <>
                      Ota-ona hisobi:{" "}
                      <b>{user.email ?? user.phone ?? user.name}</b> ·{" "}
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
                  Tarifni tanlab ariza yuboring — admin to‘lovni Telegram (
                  <b>@idrok_admin</b>) orqali rasmiylashtiradi va obunani
                  faollashtiradi.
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
                const price = story.price || STORY_SHOP_PRICE;
                return (
                  <article key={story.id} className={styles.itemCard}>
                    <ShimmerImage
                      src={story.cover}
                      sizes="150px"
                      alt={`${story.title} muqovasi`}
                      imgClassName={styles.itemCover}
                    />
                    <div className={styles.itemInfo}>
                      <h3>{story.title}</h3>
                      <p>{story.subtitle}</p>
                    </div>
                    <div className={styles.itemFoot}>
                      {owned ? (
                        <span className={styles.chipOwned}>
                          <Check size={13} /> Sotib olingan
                        </span>
                      ) : covered ? (
                        <span className={styles.chipCovered}>
                          <ShieldCheck size={13} /> Obunada ochiq
                        </span>
                      ) : (
                        <>
                          <span className={styles.itemPrice}>
                            {formatPrice(price)} so‘m
                          </span>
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
                            Sotib olish
                          </button>
                        </>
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
                const price = themeShopPrice(theme.id);
                return (
                  <article key={theme.id} className={styles.itemCard}>
                    <span className={styles.themeCover}>
                      <ThemeGlyph theme={theme.id} size={44} />
                    </span>
                    <div className={styles.itemInfo}>
                      <h3>{theme.name}</h3>
                      <p>{theme.short} olam — doimiy ochiladi</p>
                    </div>
                    <div className={styles.itemFoot}>
                      {owned ? (
                        <span className={styles.chipOwned}>
                          <Check size={13} /> Sotib olingan
                        </span>
                      ) : covered ? (
                        <span className={styles.chipCovered}>
                          <ShieldCheck size={13} /> Obunada ochiq
                        </span>
                      ) : (
                        <>
                          <span className={styles.itemPrice}>
                            {formatPrice(price)} so‘m
                          </span>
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
                            Sotib olish
                          </button>
                        </>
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

      {confirmItem &&
        createPortal(
          <div
            className={styles.confirmBackdrop}
            role="dialog"
            aria-modal="true"
            onClick={() => setConfirmItem(null)}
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
              <a
                className={styles.buyBtn}
                href="https://t.me/idrok_admin"
                target="_blank"
                rel="noreferrer"
              >
                <Send size={16} /> Telegram orqali sotib olish
              </a>
              <p className={styles.confirmNote}>
                @idrok_admin ga xarid nomini yozing. To‘lov qilgach, admin uni
                hisobingizga ochadi.
              </p>
            </div>
          </div>,
          document.body,
        )}
    </div>
  );
}
