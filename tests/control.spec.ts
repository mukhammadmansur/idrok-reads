import { execFileSync } from "node:child_process";
import { resolve } from "node:path";
import {
  expect,
  test,
  type APIRequestContext,
  type Page,
} from "@playwright/test";

// Smoke tests for the staff panel. They run against the throwaway SQLite file
// configured in playwright.config.ts; staff promotion happens through
// manage.py because no API can grant staff rights (by design).
const password = "browser-fixture-only-long-passphrase";
// The panel's address is not linked anywhere in the app — tests type it, like
// staff do.
const PANEL = "/anor-panel-7k3q";
const phoneNumber = () =>
  `+9989${Math.floor(10000000 + Math.random() * 89999999)}`;
const writeHeaders = {
  Origin: "http://127.0.0.1:5173",
  "X-WBooks-Client": "web",
};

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

async function registerViaApi(
  request: APIRequestContext,
  phone: string,
  name?: string,
): Promise<void> {
  const response = await request.post("/api/auth/register", {
    headers: writeHeaders,
    data: name ? { phone, password, name } : { phone, password },
  });
  expect(response.status()).toBe(200);
}

/**
 * Signs the panel cookie into the browser context through the API.
 *
 * Registering always sets the family cookie, and the panel deliberately ignores
 * it, so every test that wants the panel has to ask for the staff one first.
 * `page.request` shares the context's cookie jar, so the next `goto` is already
 * signed in and the login form never appears.
 */
async function panelLogin(page: Page, phone: string) {
  const response = await page.request.post("/api/control/login", {
    headers: writeHeaders,
    data: { phone, password },
  });
  expect(response.status()).toBe(200);
}

/** Types into the panel's own form — the path a real staff member uses. */
async function loginControl(page: Page, phone: string) {
  await page.goto(PANEL);
  await page.getByLabel("Telefon yoki e-mail").fill(phone);
  await page.getByLabel("Parol", { exact: true }).fill(password);
  // A cold dev server can take seconds to answer, so wait for the round trip
  // instead of racing the dashboard assertions below.
  const loggedIn = page.waitForResponse((r) =>
    r.url().endsWith("/api/control/login"),
  );
  await page.getByRole("button", { name: "Kirish", exact: true }).click();
  await loggedIn;
}

test.beforeEach(async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
});

test("staff logs in at the panel address and sees the dashboard", async ({
  page,
  request,
}) => {
  const phone = phoneNumber();
  // The anonymous API cannot read control data (checked before this context
  // registers and becomes authenticated).
  const anon = await request.get("/api/control/overview");
  expect([401, 403]).toContain(anon.status());
  // Register in the separate API context so the page stays anonymous and
  // the panel's own login form actually renders.
  await registerViaApi(request, phone);
  promoteStaff(phone);

  await loginControl(page, phone);
  await expect(
    page.getByRole("heading", { name: "Boshqaruv paneli" }),
  ).toBeVisible();
  await expect(page.getByText("Ota-onalar", { exact: true })).toBeVisible({
    timeout: 20000,
  });
  await expect(page.getByText("Faol obunalar", { exact: true })).toBeVisible();
  await expect(
    page.getByRole("heading", { name: "Farzand ismlari" }),
  ).toBeVisible();
});

test("a non-staff account is refused inside the panel's own form", async ({
  page,
  request,
}) => {
  const phone = phoneNumber();
  // A real registered account that simply has no staff rights.
  await registerViaApi(request, phone);
  await loginControl(page, phone);
  await expect(page.getByRole("alert")).toContainText(
    "Telefon yoki parol noto‘g‘ri.",
  );
  // Nothing of the panel leaked, and nobody was bounced to the family sign-in.
  await expect(page.getByRole("tab")).toHaveCount(0);
  expect(new URL(page.url()).pathname).toBe(PANEL);
});

test("staff approves a shop request and the subscription activates", async ({
  page,
  request,
}) => {
  // Parent side (separate API context): register, unlock, send a request.
  const parentPhone = phoneNumber();
  await registerViaApi(request, parentPhone);
  const status = await (await request.get("/api/parent/status")).json();
  const challenge = status.mathChallenge;
  expect(challenge).toBeTruthy();
  const unlock = await request.post("/api/parent/unlock", {
    headers: writeHeaders,
    data: {
      method: "math",
      secret: `${challenge.token}:${challenge.a * challenge.b}`,
    },
  });
  expect(unlock.ok()).toBe(true);
  const created = await request.post("/api/subscribe/request", {
    headers: writeHeaders,
    data: {
      plan: "premium-oila",
      contact: parentPhone,
      note: "E2E smoke arizasi",
    },
  });
  expect(created.status()).toBe(201);

  // Staff side: approve through the UI. The panel needs its own cookie, so the
  // test signs in there explicitly before opening the address.
  const staffPhone = phoneNumber();
  await registerViaApi(page.request, staffPhone);
  promoteStaff(staffPhone);
  await panelLogin(page, staffPhone);
  await page.goto(PANEL);
  await expect(
    page.getByRole("heading", { name: "Boshqaruv paneli" }),
  ).toBeVisible();
  await page.getByRole("tab", { name: "Arizalar" }).click();
  const card = page.locator("article", { hasText: "E2E smoke arizasi" });
  await expect(card).toBeVisible();
  await card.getByRole("button", { name: "Tasdiqlash" }).click();
  // The pending list reloads and the reviewed request disappears.
  await expect(card).toHaveCount(0);

  // The parent now has an active manual subscription.
  const session = await (await request.get("/api/session")).json();
  expect(session.subscription?.plan).toBe("premium-oila");
});

test("staff sees an advice request without a plan and cannot auto-approve it", async ({
  page,
  request,
}) => {
  const parentPhone = phoneNumber();
  await registerViaApi(request, parentPhone);
  const status = await (await request.get("/api/parent/status")).json();
  const challenge = status.mathChallenge;
  const unlock = await request.post("/api/parent/unlock", {
    headers: writeHeaders,
    data: {
      method: "math",
      secret: `${challenge.token}:${challenge.a * challenge.b}`,
    },
  });
  expect(unlock.ok()).toBe(true);
  const created = await request.post("/api/subscribe/request", {
    headers: writeHeaders,
    data: {
      plan: "",
      name: "Aziza",
      contact: parentPhone,
      note: "Maslahat kerak E2E",
    },
  });
  expect(created.status()).toBe(201);
  expect((await created.json()).request.planName).toBe("Maslahat kerak");

  const staffPhone = phoneNumber();
  await registerViaApi(page.request, staffPhone);
  promoteStaff(staffPhone);
  await panelLogin(page, staffPhone);
  await page.goto(PANEL);
  await page.getByRole("tab", { name: "Arizalar" }).click();
  const card = page.locator("article", { hasText: "Maslahat kerak E2E" });
  await expect(card).toBeVisible();
  await expect(card).toContainText("Aziza");
  await expect(card).toContainText("Maslahat arizasi");
  // No plan means no automatic subscription: staff must contact the parent.
  await expect(card.getByRole("button", { name: "Tasdiqlash" })).toBeDisabled();
  // Rejecting an advice request still works.
  page.once("dialog", (dialog) => void dialog.accept());
  await card.getByRole("button", { name: "Rad etish" }).click();
  await expect(card).toHaveCount(0);
});

test("staff gives a subscription in two clicks and cancels it from Obunachilar", async ({
  page,
  request,
}) => {
  test.setTimeout(180_000);
  const parentPhone = phoneNumber();
  await registerViaApi(request, parentPhone);
  const staffPhone = phoneNumber();
  await registerViaApi(page.request, staffPhone);
  promoteStaff(staffPhone);
  await panelLogin(page, staffPhone);
  await page.goto(PANEL);
  await expect(
    page.getByRole("heading", { name: "Boshqaruv paneli" }),
  ).toBeVisible();

  await page.getByRole("tab", { name: "Foydalanuvchilar" }).click();
  await page.getByLabel("Foydalanuvchi qidirish").fill(parentPhone);
  const row = page.getByRole("row", { name: parentPhone });
  await expect(row).toContainText("Bepul");

  // The dialog opens pre-filled (first paid plan, 1 oy): pick a plan, save.
  await row.getByRole("button", { name: "Obuna berish" }).click();
  const dialog = page.getByRole("dialog", { name: "Obuna berish" });
  await expect(dialog).toBeVisible();
  await dialog.getByLabel("Tarif").selectOption("premium-oila");
  await dialog
    .getByRole("group", { name: "Obuna muddati" })
    .getByRole("button", { name: "3 oy" })
    .click();
  await dialog.getByRole("button", { name: "Saqlash" }).click();
  await expect(dialog).toHaveCount(0);
  await expect(row).toContainText("Premium oila");
  let session = await (await request.get("/api/session")).json();
  expect(session.subscription?.plan).toBe("premium-oila");

  // The family is listed under Obunachilar → Faol with its runway.
  await page.getByRole("tab", { name: "Obunachilar" }).click();
  await page.getByLabel("Obunachi qidirish").fill(parentPhone);
  const card = page.locator("article", { hasText: parentPhone });
  await expect(card).toBeVisible();
  await expect(card).toContainText("Premium oila");
  await expect(card).toContainText("kun qoldi");
  await expect(page.getByRole("group", { name: "Obuna holati" })).toContainText(
    "Faol (",
  );

  // Cancelling drops it out of the Faol list but keeps the history visible.
  page.once("dialog", (dialogBox) => void dialogBox.accept());
  await card.getByRole("button", { name: "Bekor qilish" }).click();
  await expect(card).toHaveCount(0);
  session = await (await request.get("/api/session")).json();
  expect(session.subscription).toBeNull();
  await page
    .getByRole("group", { name: "Obuna holati" })
    .getByRole("button", { name: /Muddati o‘tgan/ })
    .click();
  await expect(card).toBeVisible();
});

test("staff creates an account with a temp password and the user must change it", async ({
  page,
  browser,
  request,
}) => {
  const staffPhone = phoneNumber();
  await registerViaApi(request, staffPhone);
  promoteStaff(staffPhone);
  await loginControl(page, staffPhone);

  await page.getByRole("tab", { name: "Foydalanuvchilar" }).click();
  await page.getByRole("button", { name: "Yangi foydalanuvchi" }).click();
  const newPhone = phoneNumber();
  await page.getByLabel("Telefon", { exact: true }).fill(newPhone);
  await page.getByRole("button", { name: "Yaratish", exact: true }).click();
  const tempCode = page.locator("code");
  await expect(tempCode).toBeVisible();
  const tempPassword = (await tempCode.textContent())!.trim();
  expect(tempPassword.length).toBeGreaterThanOrEqual(12);

  // The new user signs in and is forced to replace the temp password.
  const context = await browser.newContext({ reducedMotion: "reduce" });
  const userPage = await context.newPage();
  await userPage.goto("/account/login");
  await userPage.getByLabel("Telefon yoki e-mail").fill(newPhone);
  await userPage.getByLabel("Parol", { exact: true }).fill(tempPassword);
  await userPage
    .getByRole("button", { name: "Akkauntga kirish", exact: true })
    .click();
  await expect(
    userPage.getByRole("heading", { name: "Yangi parol o‘rnating" }),
  ).toBeVisible();
  await userPage.getByLabel("Yangi parol", { exact: true }).fill(password);
  await userPage.getByLabel("Parolni qayta kiriting").fill(password);
  await userPage
    .getByRole("button", { name: "Parolni saqlash", exact: true })
    .click();
  await expect(
    userPage.getByRole("heading", { name: "Oilamizning kutubxonasi" }),
  ).toBeVisible();
  await context.close();
});
test("the journal reads as plain Uzbek sentences and hides the raw payload", async ({
  page,
  request,
}) => {
  test.setTimeout(180_000);
  const familyPhone = phoneNumber();
  await registerViaApi(request, familyPhone, "Aziza");
  const uid = (await (await request.get("/api/session")).json()).user.id;
  const staffPhone = phoneNumber();
  // The journal only lists panel actions, so this signs the panel cookie in
  // rather than relying on the family one that registration hands out.
  await registerViaApi(page.request, staffPhone, "Xodim");
  promoteStaff(staffPhone);
  await panelLogin(page, staffPhone);
  await page.goto(PANEL);
  await expect(
    page.getByRole("heading", { name: "Boshqaruv paneli" }),
  ).toBeVisible();

  // Four staff actions, done through the same endpoints the dialogs call.
  const grant = await page.request.post(
    `/api/control/users/${uid}/subscription`,
    { headers: writeHeaders, data: { plan: "oilaviy", days: 30 } },
  );
  expect(grant.status()).toBe(200);
  const book = await page.request.post(
    `/api/control/users/${uid}/entitlements`,
    {
      headers: writeHeaders,
      data: { kind: "story", key: "kitty-bogi", days: 30 },
    },
  );
  expect(book.status()).toBe(200);
  const cancel = await page.request.delete(
    `/api/control/users/${uid}/subscription`,
    { headers: writeHeaders },
  );
  expect(cancel.status()).toBe(200);
  const revoke = await page.request.delete(
    `/api/control/users/${uid}/entitlements/story/kitty-bogi`,
    { headers: writeHeaders },
  );
  expect(revoke.status()).toBe(200);

  await page.getByRole("tab", { name: "Jurnal" }).click();
  const journal = page.locator("table").first();
  await expect(journal).toBeVisible();
  await expect(
    page.getByRole("heading", { name: "Amallar jurnali" }),
  ).toBeVisible();

  // The four sentences, in the words the panels themselves use. `.first()`
  // because control.spec.ts runs in parallel with the other /control specs and
  // they open the same book, so the journal legitimately holds duplicates.
  const body = journal.locator("tbody");
  await expect(
    body.getByText("Obuna berildi: Oilaviy · 1 oy").first(),
  ).toBeVisible();
  await expect(
    body
      .getByText(
        /Kitob ochildi: Kitty va Sehrli Bog‘ · 30 kun \(tugash: \d{2}\.\d{2}\.\d{4}\)/,
      )
      .first(),
  ).toBeVisible();
  await expect(
    body.getByText("Obuna bekor qilindi: Oilaviy").first(),
  ).toBeVisible();
  await expect(
    body.getByText("Ruxsat bekor qilindi: Kitty va Sehrli Bog‘").first(),
  ).toBeVisible();

  // "Kimga" carries the family, not a dash.
  await expect(body.getByText(`Aziza · ${familyPhone}`).first()).toBeVisible();

  // No raw JSON anywhere in the collapsed table.
  expect(await body.innerText()).not.toMatch(/[{}"]/);

  // The payload is one click away per row and collapses again. The button is
  // pinned by aria-controls: once the row is open its label becomes "Yopish",
  // so a name-based locator would quietly jump to the next collapsed row.
  const grantRow = body
    .getByRole("row")
    .filter({ hasText: "Obuna berildi: Oilaviy · 1 oy" })
    .first();
  const toggle = grantRow.getByRole("button", { name: "Batafsil" });
  await expect(toggle).toHaveAttribute("aria-expanded", "false");
  const detailId = (await toggle.getAttribute("aria-controls"))!;
  await toggle.click();
  const openToggle = body.locator(`button[aria-controls="${detailId}"]`);
  await expect(openToggle).toHaveAttribute("aria-expanded", "true");
  await expect(openToggle).toHaveText("Yopish");
  await expect(page.locator(`#${detailId} pre`)).toContainText(
    '"plan": "oilaviy"',
  );
  await openToggle.click();
  await expect(page.locator("pre")).toHaveCount(0);

  // The type filter narrows the list to the grants alone.
  await page
    .getByRole("group", { name: "Jurnal turi" })
    .getByRole("button", { name: "Ruxsatlar" })
    .click();
  await expect(body.getByText("Obuna berildi: Oilaviy · 1 oy")).toHaveCount(0);
  await expect(body.getByText(/Kitob ochildi/).first()).toBeVisible();
  await page
    .getByRole("group", { name: "Jurnal turi" })
    .getByRole("button", { name: "Hammasi" })
    .click();

  // A future date hides everything instead of pretending the list is broken.
  await page.getByLabel("Sana").fill("2099-01-01");
  await expect(page.getByText("Bu shartga mos yozuv yo‘q.")).toBeVisible();
  await page.getByLabel("Sana").fill("");

  // And the whole page still fits a phone.
  await page.setViewportSize({ width: 390, height: 844 });
  await expect
    .poll(() => page.evaluate(() => document.documentElement.scrollWidth))
    .toBeLessThanOrEqual(390);
});
