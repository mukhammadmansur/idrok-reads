import { execFileSync } from "node:child_process";
import { resolve } from "node:path";
import { expect, test, type Page } from "@playwright/test";

// Paid-content smoke tests: prices edited in the staff panel must reach
// /api/pricing and the parent shop on the next visit, with no rebuild
// anywhere. Runs against the throwaway SQLite file from playwright.config.ts.
const password = "browser-fixture-only-long-passphrase";
const phoneNumber = () =>
  `+9989${Math.floor(10000000 + Math.random() * 89999999)}`;
const writeHeaders = {
  Origin: "http://127.0.0.1:5173",
  "X-WBooks-Client": "web",
};
// The panel's address, linked from nowhere in the app.
const PANEL = "/anor-panel-7k3q";

const python = resolve(
  process.platform === "win32"
    ? "django/.venv/Scripts/python.exe"
    : "django/.venv/bin/python",
);

function promoteStaff(phone: string) {
  execFileSync(
    python,
    [
      "manage.py",
      "shell",
      "-c",
      `from core.models import User; print(User.objects.filter(phone='${phone}').update(is_staff=True))`,
    ],
    {
      cwd: resolve("django"),
      env: {
        ...process.env,
        WBOOKS_DB_PATH: resolve("django/e2e-test.sqlite3"),
      },
    },
  );
}

async function registerViaApi(page: Page, phone: string) {
  const response = await page.request.post("/api/auth/register", {
    headers: writeHeaders,
    data: { phone, password },
  });
  expect(response.status()).toBe(200);
}

async function openControl(page: Page, phone: string) {
  await registerViaApi(page, phone);
  promoteStaff(phone);
  // The panel answers only its own cookie, so sign in there explicitly.
  const staff = await page.request.post("/api/control/login", {
    headers: writeHeaders,
    data: { phone, password },
  });
  expect(staff.status()).toBe(200);
  await page.goto(PANEL);
  await check(
    page.getByRole("heading", { name: "Boshqaruv paneli" }),
  ).toBeVisible();
  await page.getByRole("tab", { name: "To‘lovli kontent" }).click();
  await check(
    page.getByRole("heading", { name: "Obuna tariflari" }),
  ).toBeVisible();
}

/**
 * A parent who is logged in and past the grown-up gate, ready to read prices.
 */
async function openShop(page: Page) {
  await registerViaApi(page, phoneNumber());
  const child = await page.request.post("/api/children", {
    headers: writeHeaders,
    data: { name: "Ali", avatar: "sun" },
  });
  expect(child.status()).toBe(201);
  const status = await (await page.request.get("/api/parent/status")).json();
  const { a, b, token } = status.mathChallenge;
  const unlocked = await page.request.post("/api/parent/unlock", {
    headers: writeHeaders,
    data: { method: "math", secret: `${token}:${a * b}` },
  });
  expect(unlocked.status()).toBe(200);
  // The gate remembers the unlock per tab, so a fresh page starts unlocked.
  await page.addInitScript(() =>
    sessionStorage.setItem("iqro.parent_session_unlocked.v1", "true"),
  );
  await page.goto("/parent/shop");
  await check(
    page.getByRole("heading", { name: "Obuna va do‘kon" }),
  ).toBeVisible();
}

test.setTimeout(180_000);
const check = expect.configure({ timeout: 30_000 });
const row = (page: Page, text: string) =>
  page.getByRole("row").filter({ hasText: text });

/**
 * The shop reads its prices during boot, and the boot gate waits only 2.5 s for
 * the content API before falling back to the bundled library. On a busy machine
 * the very first visit can therefore still show the old numbers, exactly as it
 * would for a parent who reloads — so retry through a reload instead of
 * pretending the edit never landed.
 */
async function shopShows(shop: Page, text: string) {
  const price = shop.getByText(text).first();
  if (await price.isVisible().catch(() => false)) return;
  await shop.reload({ waitUntil: "domcontentloaded" });
  await check(price).toBeVisible();
}

test.beforeEach(async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
});

/**
 * Every spec in one run shares the throwaway SQLite file, and the shop is the
 * cheapest place a stray "Kosmos olami" price would leak into. Put back what the
 * migration seeded (see 0014_pricing_management) once a test is done.
 */
const SEEDED_FEATURES: Record<string, string[]> = {
  "premium-oila": [
    "Premium kitoblar va olamlar",
    "Butun davr hisoboti",
    "Telegramga haftalik hisobot",
  ],
};

async function restorePlan(
  page: Page,
  slug: string,
  fields: Record<string, unknown>,
) {
  const restored = await page.request.patch(
    `/api/control/pricing/plans/${slug}`,
    { headers: writeHeaders, data: fields },
  );
  expect(restored.status()).toBe(200);
}

async function freeWorld(page: Page, theme: string) {
  const cleared = await page.request.patch(
    `/api/control/pricing/themes/${theme}`,
    { headers: writeHeaders, data: { price: 0, active: false } },
  );
  expect(cleared.status()).toBe(200);
}

test("staff edits a plan and the shop shows the new price and bullets", async ({
  page,
  browser,
}) => {
  await openControl(page, phoneNumber());

  await row(page, "Premium oila")
    .getByRole("button", { name: "Tahrirlash" })
    .click();
  const editor = page.locator("form");
  await check(
    editor.getByRole("spinbutton", { name: "Narx (so‘m)" }),
  ).toHaveValue("119000");
  await editor.getByRole("spinbutton", { name: "Narx (so‘m)" }).fill("149000");
  await editor
    .getByRole("textbox", { name: "Imkoniyatlar (har satrga bittasi)" })
    .fill("Premium kitoblar va olamlar\nE2E imkoniyati");
  await editor.getByRole("button", { name: "Saqlash" }).click();
  await check(page.getByRole("status")).toHaveText("Tarif saqlandi.");

  // The public payload changed, so no rebuild was involved.
  const pricing = await (await page.request.get("/api/pricing")).json();
  const plan = pricing.plans.find(
    (item: { slug: string }) => item.slug === "premium-oila",
  );
  expect(plan.price).toBe(149000);
  expect(plan.features).toContain("E2E imkoniyati");

  // A parent opening the shop sees the same numbers.
  const context = await browser.newContext({ reducedMotion: "reduce" });
  const shop = await context.newPage();
  await openShop(shop);
  const card = shop.getByRole("article").filter({ hasText: "Premium oila" });
  await check(card.getByText("149 000 so‘m")).toBeVisible();
  await check(card.getByText("E2E imkoniyati")).toBeVisible();
  await context.close();
  await restorePlan(page, "premium-oila", {
    price: 119_000,
    features: SEEDED_FEATURES["premium-oila"],
  });
});

test("staff creates a plan, prices a world and a book, and the shop follows", async ({
  page,
  browser,
}) => {
  const slug = `e2e-tarif-${Math.floor(1000 + Math.random() * 9000)}`;
  // The plan is only deactivated at the end, so the name has to be unique or a
  // second run against the same throwaway database finds two matching rows.
  const planName = `E2E tarif ${slug.slice(-4)}`;
  await openControl(page, phoneNumber());

  // A brand-new plan appears in the shop list straight away.
  await page.getByRole("button", { name: "Yangi tarif" }).click();
  const editor = page.locator("form");
  await editor.getByRole("textbox", { name: "Slug", exact: true }).fill(slug);
  await editor
    .getByRole("textbox", { name: "Nom", exact: true })
    .fill(planName);
  await editor.getByRole("spinbutton", { name: "Narx (so‘m)" }).fill("25000");
  await editor.getByRole("combobox", { name: "Davr" }).selectOption("/yil");
  await editor.getByRole("button", { name: "Saqlash" }).click();
  await check(page.getByRole("status")).toHaveText("Tarif yaratildi.");
  await check(row(page, planName)).toBeVisible();
  const created = await (await page.request.get("/api/pricing")).json();
  expect(
    created.plans.find((plan: { slug: string }) => plan.slug === slug)?.price,
  ).toBe(25000);

  // A world nobody priced yet gets a price and becomes premium for everyone.
  const cyberRow = row(page, "Kosmos olami");
  await cyberRow
    .getByRole("spinbutton", { name: "Kosmos olami narxi (so‘m)" })
    .fill("12500");
  await cyberRow
    .getByRole("checkbox", { name: "Kosmos olami sotilsin" })
    .check();
  await cyberRow.getByRole("button", { name: "Saqlash" }).click();
  await check(cyberRow.getByRole("status")).toHaveText("Olam narxi saqlandi.");
  const pricing = await (await page.request.get("/api/pricing")).json();
  expect(
    pricing.themes.find((theme: { id: string }) => theme.id === "cyber")?.price,
  ).toBe(12500);

  // A single book gets its own price through the same panel.
  const bookRow = row(page, "Kitty va Sehrli Bog‘");
  await bookRow
    .getByRole("spinbutton", { name: "Kitty va Sehrli Bog‘ narxi (so‘m)" })
    .fill("27000");
  await bookRow.getByRole("button", { name: "Saqlash" }).click();
  await check(bookRow.getByRole("status")).toHaveText("Kitob narxi saqlandi.");
  const story = await (
    await page.request.get("/api/content/stories/kitty-bogi")
  ).json();
  expect(story.price).toBe(27000);

  // The shop lists the newly priced world and the new book price.
  const context = await browser.newContext({ reducedMotion: "reduce" });
  const shop = await context.newPage();
  await openShop(shop);
  await shop.getByRole("tab", { name: "Do‘kon" }).click();
  await shopShows(shop, "12 500 so‘m");
  await shopShows(shop, "27 000 so‘m");
  await context.close();
  // Leave nothing priced that the site did not ship with, or the theme specs
  // that run later in the same database meet a locked "Kosmos olami".
  await freeWorld(page, "cyber");
  await restorePlan(page, slug, { active: false });
  const book = await page.request.patch("/api/control/stories/kitty-bogi", {
    headers: writeHeaders,
    data: { price: 19_000 },
  });
  expect(book.status()).toBe(200);
});
