import { execFileSync } from "node:child_process";
import { resolve } from "node:path";
import { test, expect, type APIRequestContext } from "@playwright/test";

// Smoke tests for the staff control panel. They run against the throwaway
// SQLite file configured in playwright.config.ts; staff promotion happens
// through manage.py because no API can grant staff rights (by design).
const password = "browser-fixture-only-long-passphrase";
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
): Promise<void> {
  const response = await request.post("/api/auth/register", {
    headers: writeHeaders,
    data: { phone, password },
  });
  expect(response.status()).toBe(200);
}

async function loginControl(
  page: import("@playwright/test").Page,
  phone: string,
) {
  await page.goto("/control");
  await page.getByLabel("Telefon yoki e-mail").fill(phone);
  await page.getByLabel("Parol", { exact: true }).fill(password);
  // A cold dev server can take seconds to answer, so wait for the round trip
  // instead of racing the dashboard assertions below.
  const loggedIn = page.waitForResponse((r) =>
    r.url().endsWith("/api/auth/login"),
  );
  await page.getByRole("button", { name: "Kirish", exact: true }).click();
  await loggedIn;
}

test.beforeEach(async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
});

test("staff logs in at /control and sees the dashboard", async ({
  page,
  request,
}) => {
  const phone = phoneNumber();
  // The anonymous API cannot read control data (checked before this context
  // registers and becomes authenticated).
  const anon = await request.get("/api/control/overview");
  expect([401, 403]).toContain(anon.status());
  // Register in the separate API context so the page stays anonymous and
  // the /control login form actually renders.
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

test("a non-staff account is rejected at /control", async ({
  page,
  request,
}) => {
  const phone = phoneNumber();
  await registerViaApi(request, phone);
  await loginControl(page, phone);
  await expect(
    page.getByRole("heading", { name: "Ruxsat yo‘q" }),
  ).toBeVisible();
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

  // Staff side: approve through the UI. Registering via page.request already
  // signs the page context in, so /control opens straight to the panel.
  const staffPhone = phoneNumber();
  await registerViaApi(page.request, staffPhone);
  promoteStaff(staffPhone);
  await page.goto("/control");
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
  await page.goto("/control");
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
  await page.goto("/control");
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
  await expect(
    page.getByRole("group", { name: "Obuna holati" }),
  ).toContainText("Faol (");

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
