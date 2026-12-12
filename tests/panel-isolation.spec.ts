import { execFileSync } from "node:child_process";
import { resolve } from "node:path";
import {
  expect,
  test,
  type APIRequestContext,
  type Page,
} from "@playwright/test";

// The panel's three guarantees, tested together: it is a separate sign-in, it
// keeps its own neutral look, and nothing in the app points at it.
//
// The old `/control` address is deliberately not redirected — a typo, an old
// bookmark or a curious visitor must learn nothing about the panel.

const PANEL = "/anor-panel-7k3q";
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

/** Registers in an isolated cookie jar so the page stays a stranger. */
async function registerFamily(
  request: APIRequestContext,
  phone: string,
): Promise<void> {
  const response = await request.post("/api/auth/register", {
    headers: writeHeaders,
    data: { phone, password },
  });
  expect(response.status()).toBe(200);
}

/** Seeds the guest progress blob so the app paints this world on `<html>`. */
async function seedTheme(page: Page, theme: string) {
  await page.addInitScript((value) => {
    localStorage.setItem(
      "iqro.progress.v1",
      JSON.stringify({
        version: 1,
        reading: {},
        quizzes: {},
        theme: value,
      }),
    );
  }, theme);
}

/** Signs the browser into the family app and gives it one child profile. */
async function signInToApp(page: Page, phone: string) {
  await page.goto("/account/login");
  await page.getByLabel("Telefon yoki e-mail").fill(phone);
  await page.getByLabel("Parol", { exact: true }).fill(password);
  const signedIn = page.waitForResponse((r) =>
    r.url().endsWith("/api/auth/login"),
  );
  await page
    .getByRole("button", { name: "Akkauntga kirish", exact: true })
    .click();
  await signedIn;
  // Without a child profile the app would only offer onboarding, and `/library`
  // would bounce to /parent, so create one in the page's own cookie jar.
  const child = await page.request.post("/api/children", {
    headers: writeHeaders,
    data: { name: "Test bolasi", avatar: "sun" },
  });
  expect(child.status()).toBe(201);
  await page.goto("/library");
  await expect(
    page.getByRole("heading", { name: "Oilamizning kutubxonasi" }),
  ).toBeVisible({ timeout: 20000 });
}

/** Signs the panel cookie into the same context the page uses. */
async function panelLogin(page: Page, phone: string) {
  const response = await page.request.post("/api/control/login", {
    headers: writeHeaders,
    data: { phone, password },
  });
  expect(response.status()).toBe(200);
}

/** The two session cookies, as the browser actually stores them. */
async function cookieKeys(page: Page) {
  const cookies = await page.context().cookies();
  return cookies
    .filter((c) => c.value && c.name.startsWith("wbooks_"))
    .map((c) => `${c.name}@${c.path}`);
}

/** Everything the panel paints with, read off the live page. */
function measurePanel() {
  return {
    theme: document.documentElement.dataset.theme ?? null,
    body: getComputedStyle(document.body).backgroundColor,
    frame: (() => {
      const node = document.querySelector<HTMLElement>("[data-panel]");
      const style = node ? getComputedStyle(node) : null;
      return style
        ? {
            background: style.backgroundColor,
            color: style.color,
            family: style.fontFamily,
          }
        : null;
    })(),
    card: (() => {
      // The heading is the piece that reads `--font-display`, the token each
      // world overrides, so a leak shows up here first.
      const node = document.querySelector<HTMLElement>("[data-panel] main h1");
      const style = node ? getComputedStyle(node) : null;
      return style
        ? { color: style.color, family: style.fontFamily, size: style.fontSize }
        : null;
    })(),
  };
}

test.beforeEach(async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
});

// A cold `npm run dev` turns the first page load of the run into tens of
// seconds of dependency transforms, which the suite's 60s default would spend
// on the server rather than on the panel.
test.setTimeout(150_000);

test("the panel opens with its own form instead of bouncing to the app login", async ({
  page,
}) => {
  await seedTheme(page, "kitty");
  await page.goto(PANEL);
  await expect(page.getByLabel("Telefon yoki e-mail")).toBeVisible();
  await expect(page.getByLabel("Parol", { exact: true })).toBeVisible();
  await expect(
    page.getByRole("heading", { name: "Boshqaruv paneli" }),
  ).toBeVisible();
  // Still this address: no redirect to /account/login, and no app sign-in card.
  expect(new URL(page.url()).pathname).toBe(PANEL);
  await expect(
    page.getByRole("button", { name: "Akkauntga kirish" }),
  ).toHaveCount(0);
  await expect(page.getByRole("tab")).toHaveCount(0);
});

test("a wrong staff password is answered in that same form", async ({
  page,
  request,
}) => {
  const phone = phoneNumber();
  await registerFamily(request, phone);
  promoteStaff(phone);
  // Hold the answer back so the button really shows it is working.
  await page.route("*/api/control/login", async (route) => {
    await new Promise((done) => setTimeout(done, 600));
    await route.fallback();
  });
  await page.goto(PANEL);
  await page
    .getByLabel("Telefon yoki e-mail")
    .fill(phone);
  await page
    .getByLabel("Parol", { exact: true })
    .fill("not-the-right-passphrase");
  await page.getByRole("button", { name: "Kirish", exact: true }).click();
  await expect(page.getByRole("button", { name: "Kutilmoqda…" })).toBeVisible();
  await expect(page.getByRole("alert")).toContainText(
    "Telefon yoki parol noto‘g‘ri.",
  );
  expect(new URL(page.url()).pathname).toBe(PANEL);
  expect(await cookieKeys(page)).not.toContain("wbooks_staff@/api/control");
});

test("the right staff password opens the panel without entering the child app", async ({
  page,
  request,
}) => {
  const phone = phoneNumber();
  await registerFamily(request, phone);
  promoteStaff(phone);
  await seedTheme(page, "kitty");
  await page.goto(PANEL);
  await page.getByLabel("Telefon yoki e-mail").fill(phone);
  await page.getByLabel("Parol", { exact: true }).fill(password);
  const answered = page.waitForResponse((r) =>
    r.url().endsWith("/api/control/login"),
  );
  await page.getByRole("button", { name: "Kirish", exact: true }).click();
  await answered;
  await expect(page.getByRole("tab", { name: "Foydalanuvchilar" })).toBeVisible();
  await expect(page.getByRole("tab", { name: "Jurnal" })).toBeVisible();
  // Nobody was walked into the child app, and no family session appeared.
  expect(new URL(page.url()).pathname).toBe(PANEL);
  const session = await (await page.request.get("/api/session")).json();
  expect(session.user).toBeNull();
});

test("logging out of the panel leaves the family session alone", async ({
  page,
  request,
}) => {
  const familyPhone = phoneNumber();
  await registerFamily(request, familyPhone);
  await signInToApp(page, familyPhone);
  const staffPhone = phoneNumber();
  await registerFamily(request, staffPhone);
  promoteStaff(staffPhone);

  // Both sign-ins live in this one browser context, in cookies with different
  // paths: the panel's cookie cannot reach the app's endpoints and vice versa.
  await panelLogin(page, staffPhone);
  await page.goto(PANEL);
  await expect(page.getByRole("tab", { name: "Dashboard" })).toBeVisible();
  expect(await cookieKeys(page)).toEqual(
    expect.arrayContaining([
      "wbooks_session@/api",
      "wbooks_staff@/api/control",
    ]),
  );

  await page.getByRole("button", { name: "Chiqish", exact: true }).click();
  await expect(page.getByLabel("Telefon yoki e-mail")).toBeVisible();
  expect((await page.request.get("/api/control/overview")).status()).toBe(401);

  // The family is still exactly where they were.
  const session = await (await page.request.get("/api/session")).json();
  expect(session.user?.phone).toBe(familyPhone);
  await page.goto("/library");
  await expect(
    page.getByRole("heading", { name: "Oilamizning kutubxonasi" }),
  ).toBeVisible();
});

test("the panel keeps its look in every world the app can pick", async ({
  page,
  request,
}) => {
  const phone = phoneNumber();
  await registerFamily(request, phone);
  promoteStaff(phone);
  await seedTheme(page, "classic");
  await page.goto(PANEL);
  await expect(page.getByLabel("Telefon yoki e-mail")).toBeVisible();
  // The app really is themed — otherwise this test would prove nothing.
  expect(await page.evaluate(() => document.documentElement.dataset.theme)).toBe(
    "classic",
  );

  const read = () => page.evaluate(measurePanel);
  const baseline = await read();
  const shot = await page.screenshot();

  for (const world of ["kitty", "forest", "ghost", "cyber", "pirate"]) {
    // Exactly what the app writes on <html> when a child picks a world.
    await page.evaluate((value) => {
      document.documentElement.dataset.theme = value;
    }, world);
    const now = await read();
    expect(now, `the panel changed appearance under ${world}`).toEqual({
      ...baseline,
      theme: world,
    });
    expect(await page.screenshot(), `${world} repaints the panel`).toEqual(shot);
  }
});

test("a signed-in panel keeps its look too", async ({ page, request }) => {
  const phone = phoneNumber();
  await registerFamily(request, phone);
  promoteStaff(phone);
  await panelLogin(page, phone);
  await seedTheme(page, "classic");
  await page.goto(PANEL);
  await expect(page.getByRole("tab", { name: "Dashboard" })).toBeVisible();
  await expect(page.getByText("Ota-onalar", { exact: true })).toBeVisible({
    timeout: 20000,
  });
  const read = () =>
    page.evaluate(() => {
      const tabs = document.querySelector<HTMLElement>('[role="tablist"]');
      const style = tabs ? getComputedStyle(tabs) : null;
      return {
        theme: document.documentElement.dataset.theme ?? null,
        body: getComputedStyle(document.body).backgroundColor,
        frame: getComputedStyle(
          document.querySelector<HTMLElement>("[data-panel]")!,
        ).backgroundColor,
        tablist: style
          ? { background: style.backgroundColor, border: style.borderTopColor }
          : null,
      };
    });
  const baseline = await read();
  for (const world of ["kitty", "ghost", "cyber"]) {
    await page.evaluate((value) => {
      document.documentElement.dataset.theme = value;
    }, world);
    expect(await read(), `${world} leaks into the dashboard`).toEqual({
      ...baseline,
      theme: world,
    });
  }
});

test("a family session is not a panel pass", async ({ page, request }) => {
  const phone = phoneNumber();
  await registerFamily(request, phone);
  promoteStaff(phone);
  // The browser signs into the app as this very staff person. Their family
  // cookie is a real, valid session — and still not a panel credential.
  await signInToApp(page, phone);
  await page.goto(PANEL);
  await expect(page.getByLabel("Telefon yoki e-mail")).toBeVisible();
  await expect(page.getByRole("tab")).toHaveCount(0);
  expect((await page.request.get("/api/control/overview")).status()).toBe(401);
});

test("the old /control address is just a missing page", async ({ page }) => {
  await page.goto("/control");
  // Locally Vite answers every path with the app shell, so what must hold
  // everywhere is the app's own 404 screen and no trace of the panel. (On
  // Vercel the rewrite excludes this path outright, so it is a real HTTP 404.)
  expect(new URL(page.url()).pathname).toBe("/control");
  await expect(
    page.getByRole("heading", { name: "Bu sahifa topilmadi" }),
  ).toBeVisible();
  await expect(page.getByLabel("Telefon yoki e-mail")).toHaveCount(0);
});

test("no public page, footer or error screen links to the panel", async ({
  page,
}) => {
  for (const path of [
    "/",
    "/account/login",
    "/account/register",
    "/library",
    "/parent",
    "/nothing-here",
  ]) {
    await page.goto(path);
    expect(await page.content(), `${path} links to the panel`).not.toContain(
      "anor-panel",
    );
  }
});
