import { execFileSync } from "node:child_process";
import { resolve } from "node:path";
import {
  test,
  expect,
  type Page,
  type APIRequestContext,
} from "@playwright/test";
import AxeBuilder from "@axe-core/playwright";

// These scenarios run against the real API with the isolated in-memory
// database configured in playwright.config.ts. Every test owns a fresh account.
const password = "browser-fixture-only-long-passphrase";
const address = () => `parent-${crypto.randomUUID()}@example.invalid`;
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

/** Staff rights cannot be granted through any API, so they are set in the DB. */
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

/**
 * Lifts the free tier's single-child cap for one family.
 *
 * A free account owns exactly one child profile, so every multi-child scenario
 * below has to describe a real subscriber. Nothing public buys a plan, so the
 * grant goes through the same staff endpoint the panel uses, in its own cookie
 * jar — the page keeps the parent's session untouched. Because that endpoint
 * answers only the panel cookie, this helper signs in there first.
 */
async function grantUnlimitedChildren(
  request: APIRequestContext,
  familyUid: string,
) {
  const staffPhone = phoneNumber();
  const registered = await request.post("/api/auth/register", {
    headers: writeHeaders,
    data: { phone: staffPhone, password },
  });
  expect(registered.status()).toBe(200);
  promoteStaff(staffPhone);
  const panel = await request.post("/api/control/login", {
    headers: writeHeaders,
    data: { phone: staffPhone, password },
  });
  expect(panel.status()).toBe(200);
  const granted = await request.post(
    `/api/control/users/${familyUid}/subscription`,
    { headers: writeHeaders, data: { plan: "premium-oila", days: 30 } },
  );
  expect(granted.status()).toBe(200);
  expect((await granted.json()).subscription.plan).toBe("premium-oila");
}

const childButton = (page: Page, name: string) =>
  page
    .getByRole("region", { name: "Kim kitob o‘qiydi?" })
    .getByRole("button", { name });

async function axe(page: Page) {
  const result = await new AxeBuilder({ page })
    .withTags(["wcag2a", "wcag2aa"])
    .analyze();
  expect(result.violations.map((v) => `${v.id}: ${v.help}`)).toEqual([]);
}

async function noOverflow(page: Page) {
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth,
    ),
  ).toBe(true);
}

async function signUp(page: Page, phone: string, email?: string) {
  await page.goto("/account/register");
  await page.getByLabel("Telefon raqamingiz").fill(phone);
  await page.getByLabel("Parol", { exact: true }).fill(password);
  await page.getByLabel("Parolni qayta kiriting").fill(password);
  if (email) await page.getByLabel(/E-mail/).fill(email);
  await page
    .getByRole("button", { name: "Akkaunt yaratish", exact: true })
    .click();
  await expect(
    page.getByRole("heading", { name: "Birinchi profilni qo‘shing" }),
    // The first cold visit still has to build the onboarding route, which is
    // slower than the 5s default expect timeout on a loaded machine.
  ).toBeVisible({ timeout: 20000 });
}

async function signIn(page: Page, identifier: string) {
  await page.goto("/account/login");
  await page.getByLabel("Telefon yoki e-mail").fill(identifier);
  await page.getByLabel("Parol", { exact: true }).fill(password);
  await page
    .getByRole("button", { name: "Akkauntga kirish", exact: true })
    .click();
  await expect(
    page.getByRole("heading", { name: "Oilamizning kutubxonasi" }),
  ).toBeVisible({ timeout: 20000 });
}

/** Registers a parent and the first child. The app then enters child mode, which locks parent controls. */
async function register(
  page: Page,
  phone: string,
  name = "Kitobxon",
  email?: string,
) {
  await signUp(page, phone, email);
  const locked = page.waitForResponse(
    (r) => r.url().endsWith("/api/parent/lock") && r.ok(),
  );
  // A background session refresh remounts this form and wipes the typed name,
  // so keep filling until the click really lands and child mode starts.
  await expect(async () => {
    const field = page.getByLabel("Farzandingizning ismi");
    if (await field.isVisible()) {
      await field.fill(name);
      const submit = page.getByRole("button", {
        name: "Profilni yaratish",
        exact: true,
      });
      await expect(submit).toBeEnabled();
      await submit.click({ timeout: 5000 });
    }
    await expect(page).toHaveURL(/127\.0\.0\.1:5173\/$/);
  }).toPass({ timeout: 30000 });
  await locked;
}

/** Opens the parent section by solving the grown-up math challenge shown while no PIN is set. */
async function unlock(page: Page) {
  // A previous unlock only lives in the tab session; drop it so the gate
  // really re-opens and re-unlocks the server, as a fresh visit would.
  await page.evaluate(() =>
    sessionStorage.removeItem("iqro.parent_session_unlocked.v1"),
  );
  await page.goto("/parent");
  const gate = page.getByRole("dialog", { name: "Ota-onalar paneli" });
  await expect(gate).toBeVisible();
  const question = gate.locator('[class*="mathQuestion"]');
  await expect(question).toBeVisible();
  const children = page.getByRole("heading", {
    name: "Farzandlarim",
    exact: true,
  });
  const wrong = gate.getByText("Noto‘g‘ri javob");
  const key = (name: string) => gate.getByRole("button", { name, exact: true });
  // Everything before "=" names the problem; the typed digits are appended after
  // it ("5 × 9 = 45"). The gate paints a locally generated product first and
  // swaps in the signed server challenge as soon as the account status lands, so
  // the pair is read once it stops changing.
  const problem = async () =>
    ((await question.textContent()) ?? "").split("=")[0].replace(/\s+/g, "");
  const stableProblem = async () => {
    let prev = await problem();
    for (let wait = 0; wait < 20; wait++) {
      await page.waitForTimeout(150);
      const next = await problem();
      if (next === prev) return next;
      prev = next;
    }
    return prev;
  };
  for (let attempt = 0; attempt < 6; attempt++) {
    // While a check is in flight every key is disabled, and a challenge swap
    // leaves the previous digits on screen, so start from a clean keypad.
    await expect(key("7"))
      .toBeEnabled({ timeout: 15000 })
      .catch(() => undefined);
    const typed = ((await question.textContent()) ?? "").split("=")[1]?.trim();
    if (typed && typed !== "?") {
      await key("Tozalash")
        .click()
        .catch(() => undefined);
    }
    const pair = (await stableProblem()).match(/\d+/g);
    if (!pair || pair.length < 2) {
      // Never mid-swap: waiting another beat beats typing "NaN" into the keypad.
      await page.waitForTimeout(300);
      continue;
    }
    const [a, b] = pair.map(Number);
    for (const digit of String(a * b)) {
      await key(digit).click();
    }
    // The shake text from the attempt before this one is still on screen, and a
    // race that reads it as "visible" answers instantly — retrying without ever
    // waiting for this check. The first accepted keypress clears it.
    await wrong
      .waitFor({ state: "hidden", timeout: 3000 })
      .catch(() => undefined);
    const opened = await Promise.race([
      gate
        .waitFor({ state: "hidden", timeout: 15000 })
        .then(() => true)
        .catch(() => false),
      wrong
        .waitFor({ state: "visible", timeout: 15000 })
        .then(() => false)
        .catch(() => true),
    ]);
    if (opened) break;
  }
  await expect(children).toBeVisible();
}

/** Requires an unlocked parent section. */
async function addChild(page: Page, name: string) {
  await page.goto("/account");
  await page
    .getByRole("button", { name: "Farzandingizni qo‘shing", exact: true })
    .click();
  await page.getByLabel("Farzandingizning ismi", { exact: true }).fill(name);
  await page
    .getByRole("button", { name: "Profilni yaratish", exact: true })
    .click();
  await expect(childButton(page, name)).toHaveAttribute("aria-pressed", "true");
}

async function session(page: Page) {
  return (await page.request.get("/api/session")).json();
}

const position = (page: Page) =>
  page.getByRole("progressbar", { name: /o‘qish jarayoni/ });

async function nextPage(page: Page) {
  const before = Number(await position(page).getAttribute("aria-valuenow"));
  await page.getByRole("button", { name: "Keyingi", exact: true }).click();
  await expect(position(page)).toHaveAttribute(
    "aria-valuenow",
    String(before + 1),
  );
}

/** Opens “Oyga maktub” and turns to the given 1-based page. */
async function readingPage(page: Page, index: number) {
  await page.goto("/read/oy-dosti");
  await expect(position(page)).toHaveAttribute("aria-valuenow", /\d/);
  for (
    let current = Number(await position(page).getAttribute("aria-valuenow"));
    current < index;
    current++
  )
    await nextPage(page);
  await expect(position(page)).toHaveAttribute("aria-valuenow", String(index));
}

async function savedPage(page: Page, child: string) {
  const response = await page.request.get(`/api/children/${child}/progress`);
  return (await response.json()).progress.reading["oy-dosti"]?.page;
}

const pendingKeys = (page: Page) =>
  page.evaluate(
    () =>
      Object.keys(localStorage).filter((key) =>
        key.startsWith("wbooks.pending.v1:"),
      ).length,
  );

test.beforeEach(async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
});

test("a parent continues the same child on another device and logout revokes the session", async ({
  page,
  browser,
}) => {
  // Two browsers, one registration, four page flips and a logout: 54s even when
  // nothing else runs, so the shared 60s budget only ever failed the machine.
  test.setTimeout(150_000);
  const email = address();
  const phone = phoneNumber();
  await register(page, phone, "Quyoshvoy", email);
  const child = (await session(page)).selectedChildId;
  await readingPage(page, 4);
  await expect.poll(() => savedPage(page, child)).toBe(3);

  const context = await browser.newContext({ reducedMotion: "reduce" });
  const second = await context.newPage();
  await signIn(second, phone);
  await expect(second.getByText(email, { exact: true })).toBeVisible();
  await second.goto("/read/oy-dosti");
  await expect(position(second)).toHaveAttribute("aria-valuenow", "4");

  const cookie = (await context.cookies()).find(
    (c) => c.name === "wbooks_session",
  )!;
  expect(cookie.httpOnly).toBe(true);
  expect(cookie.sameSite).toBe("Lax");
  expect(
    await second.evaluate(
      (secret) =>
        Object.values(localStorage).some((value) => value.includes(secret)),
      password,
    ),
  ).toBe(false);

  await second.goto("/account");
  await second.getByRole("button", { name: "Chiqish", exact: true }).click();
  await expect(second).toHaveURL(/127\.0\.0\.1:5173\/$/);
  const signedOut = await second.request.get("/api/session");
  expect(signedOut.status()).toBe(200);
  expect((await signedOut.json()).user).toBeNull();
  await context.close();
});

test("switching siblings resets the reader and another parent cannot load their progress", async ({
  page,
  browser,
  request,
}) => {
  // Two children, a second parent and a cross-account probe in one test: the
  // 60s default measured the machine, not the app.
  test.setTimeout(150_000);
  const familyPhone = phoneNumber();
  await register(page, familyPhone, "Birinchi");
  const first = (await session(page)).selectedChildId;
  await readingPage(page, 3);
  await expect.poll(() => savedPage(page, first)).toBe(2);

  await grantUnlimitedChildren(request, (await session(page)).user.id);
  await unlock(page);
  await addChild(page, "Ikkinchi");
  await page.goto("/read/oy-dosti");
  await expect(position(page)).toHaveAttribute("aria-valuenow", "1");

  // The reader is child mode, so switching back needs the parent again.
  await unlock(page);
  await page.goto("/account");
  await childButton(page, "Birinchi").click();
  await expect(childButton(page, "Birinchi")).toHaveAttribute(
    "aria-pressed",
    "true",
  );
  await page.goto("/read/oy-dosti");
  await expect(position(page)).toHaveAttribute("aria-valuenow", "3");

  const context = await browser.newContext();
  const stranger = await context.newPage();
  await signUp(stranger, phoneNumber());
  expect(
    (await stranger.request.get(`/api/children/${first}/progress`)).status(),
  ).toBe(404);
  await context.close();
});

test("a child can switch to a sibling but never into the parent panel without the parent", async ({
  page,
  request,
}) => {
  const familyPhone = phoneNumber();
  await register(page, familyPhone, "Asal");
  const asal = (await session(page)).selectedChildId;
  await grantUnlimitedChildren(request, (await session(page)).user.id);
  await unlock(page);
  await addChild(page, "Bobur");
  const bobur = (await session(page)).selectedChildId;
  expect(bobur).not.toBe(asal);
  await page.goto("/");
  await expect
    .poll(
      async () =>
        (await (await page.request.get("/api/parent/status")).json()).unlocked,
    )
    .toBe(false);
  // The switcher lives on the child's own profile page now: the sidebar pill
  // is a link there and "Kim o‘qiydi?" is a plain section, so moving between
  // two children of the same family is not a grown-up action.
  await page.getByRole("link", { name: /profilni almashtirish/i }).click();
  await expect(page).toHaveURL(/\/profile$/);
  const switcher = page.getByRole("region", { name: "Kim o‘qiydi?" });
  await expect(switcher.getByRole("button", { name: "Bobur" })).toHaveAttribute(
    "aria-pressed",
    "true",
  );
  await switcher.getByRole("button", { name: "Asal" }).click();
  await expect(async () => {
    expect((await session(page)).selectedChildId).toBe(asal);
  }).toPass();
  await expect(switcher.getByRole("button", { name: "Asal" })).toHaveAttribute(
    "aria-pressed",
    "true",
  );
  await expect(switcher.getByRole("button", { name: "Bobur" })).toHaveAttribute(
    "aria-pressed",
    "false",
  );
  // What the lock does protect: the panel stays behind the gate.
  await page.goto("/parent");
  await expect(
    page.getByRole("dialog", { name: "Ota-onalar paneli" }),
  ).toBeVisible();
  await expect(
    page.getByRole("heading", { name: "Farzandlarim", exact: true }),
  ).toHaveCount(0);
});

test("offline events survive reload and sync exactly once after reconnect", async ({
  page,
}) => {
  await register(page, phoneNumber(), "Bardosh");
  const child = (await session(page)).selectedChildId;
  await readingPage(page, 2);
  await expect.poll(() => savedPage(page, child)).toBe(1);

  await page.route("**/api/children/*/events", (route) => route.abort());
  await nextPage(page);
  await expect.poll(() => pendingKeys(page)).toBeGreaterThan(0);
  await page.reload();
  await expect(position(page)).toHaveAttribute("aria-valuenow", "3");

  await page.unroute("**/api/children/*/events");
  await page.evaluate(() => dispatchEvent(new Event("online")));
  await expect.poll(() => savedPage(page, child)).toBe(2);
  await expect.poll(() => pendingKeys(page)).toBe(0);
});

test("legacy guest reading never leaks into the parent account", async ({
  page,
}) => {
  await page.addInitScript(() => {
    if (localStorage.getItem("guest-seeded")) return;
    localStorage.setItem("guest-seeded", "1");
    localStorage.setItem(
      "iqro.progress.v1",
      JSON.stringify({
        version: 1,
        theme: "classic",
        reading: {
          "oy-dosti": {
            page: 0,
            startedAt: "2026-11-12T00:00:00Z",
            completedAt: "2026-11-12T00:01:00Z",
          },
        },
        quizzes: {},
      }),
    );
  });
  await register(page, phoneNumber(), "Mehr");
  const child = (await session(page)).selectedChildId;
  const before = await (
    await page.request.get(`/api/children/${child}/progress`)
  ).json();
  expect(before.progress.reading).toEqual({});

  // The manual import step was removed; the old guest store must simply stay
  // on the device and never be silently copied into the account.
  expect(
    await page.evaluate(
      () =>
        JSON.parse(localStorage.getItem("iqro.progress.v1")!).reading[
          "oy-dosti"
        ].completedAt,
    ),
  ).toBe("2026-11-12T00:01:00Z");
});

test("account forms and signed-in pages remain accessible at mobile width", async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 1000 });
  await page.goto("/account/login");
  await expect(page.getByLabel("Telefon yoki e-mail")).toBeVisible();
  await axe(page);
  await noOverflow(page);

  await page.goto("/account/register");
  await expect(page.getByLabel("Parolni qayta kiriting")).toBeVisible();
  await axe(page);
  await noOverflow(page);

  await register(page, phoneNumber(), "Yulduz");
  await axe(page);
  await noOverflow(page);
  await page.goto("/account");
  await expect(childButton(page, "Yulduz")).toBeVisible();
  await axe(page);
  await noOverflow(page);
});

test("a quiz completed during a write outage is saved once with server-graded answers", async ({
  page,
}) => {
  await register(page, phoneNumber(), "Bilimdon");
  const child = (await session(page)).selectedChildId;
  await page.goto("/quiz/general");
  await page.route("**/api/children/*/events", (route) => route.abort());
  for (const [answer, next] of [
    ["Suv va quyosh nuri", "Keyingi savol"],
    ["Uni tinglash", "Keyingi savol"],
    ["Kit", "Natijani ko‘rish"],
  ]) {
    await page.getByText(answer, { exact: true }).click();
    await page
      .getByRole("button", { name: "Javobni tekshirish", exact: true })
      .click();
    await page.getByRole("button", { name: next, exact: true }).click();
  }
  await expect(
    page.getByRole("heading", { name: "Ajoyib, bilimdon!" }),
  ).toBeVisible();

  // The best score survives a reload while the write is still pending.
  await page.reload();
  await expect(page.getByText("Eng yaxshi: 3", { exact: true })).toBeVisible();
  await page.unroute("**/api/children/*/events");
  await page.evaluate(() => dispatchEvent(new Event("online")));
  await expect
    .poll(async () => {
      const result = await (
        await page.request.get(`/api/children/${child}/progress`)
      ).json();
      return result.progress.quizzes.general;
    })
    .toMatchObject({ score: 3, total: 3, attempts: 1 });
  await expect.poll(() => pendingKeys(page)).toBe(0);
  await page.reload();
  await expect(page.getByText("Eng yaxshi: 3", { exact: true })).toBeVisible();
});

test("an expired session never exposes its child as the guest and pending work resumes on login", async ({
  page,
}) => {
  const phone = phoneNumber();
  await register(page, phone, "SirliProfil");
  const child = (await session(page)).selectedChildId;
  await readingPage(page, 2);
  await expect.poll(() => savedPage(page, child)).toBe(1);

  await page.request.post("/api/auth/logout", {
    headers: writeHeaders,
    data: {},
  });
  await page.getByRole("button", { name: "Keyingi", exact: true }).click();
  await expect.poll(async () => !(await session(page)).user).toBe(true);

  await page.goto("/account");
  await expect(page.getByLabel("Telefon yoki e-mail")).toBeVisible();
  await expect(page.getByText("SirliProfil", { exact: true })).toHaveCount(0);
  await signIn(page, phone);
  await expect(childButton(page, "SirliProfil")).toHaveAttribute(
    "aria-pressed",
    "true",
  );
  await expect.poll(() => savedPage(page, child)).toBe(2);
});

test("one tab cannot discard another tab’s durable pending reading events", async ({
  page,
  context,
}) => {
  await register(page, phoneNumber(), "IkkiOyna");
  const child = (await session(page)).selectedChildId;
  await readingPage(page, 1);
  await expect.poll(() => savedPage(page, child)).toBe(0);

  const second = await context.newPage();
  await second.emulateMedia({ reducedMotion: "reduce" });
  await second.goto("/read/oy-dosti");
  await expect(position(second)).toHaveAttribute("aria-valuenow", "1");
  await page.route("**/api/children/*/events", (r) => r.abort());
  await second.route("**/api/children/*/events", (r) => r.abort());
  await nextPage(page);
  await nextPage(second);
  await nextPage(second);
  await second.close();

  await page.unroute("**/api/children/*/events");
  await page.evaluate(() => dispatchEvent(new Event("online")));
  await expect.poll(() => savedPage(page, child)).toBe(2);
});

test("the parent PIN is required after returning to child mode and protects the server", async ({
  page,
}) => {
  await register(page, phoneNumber(), "Azizbek");
  await unlock(page);
  await page.goto("/parent/settings");
  await page.getByLabel("Yangi PIN").fill("4826");
  await page.getByLabel("Tasdiqlang").fill("4826");
  await page
    .getByRole("button", { name: "PIN-kodni saqlash", exact: true })
    .click();
  await expect(
    page.getByText("4 xonali PIN-kod muvaffaqiyatli saqlandi.", {
      exact: true,
    }),
  ).toBeVisible();

  await page
    .getByRole("link", { name: "Kutubxonaga qaytish", exact: true })
    .click();
  await expect(page).toHaveURL(/127\.0\.0\.1:5173\/$/);
  await expect
    .poll(
      async () =>
        (await (await page.request.get("/api/parent/status")).json()).unlocked,
    )
    .toBe(false);
  expect((await page.request.get("/api/parent/overview")).status()).toBe(403);

  await page.goto("/parent");
  const gate = page.getByRole("dialog", { name: "Ota-onalar paneli" });
  await expect(gate).toBeVisible();
  await expect(
    page.getByText("Davom etish uchun 4 xonali PIN-kodni kiriting"),
  ).toBeVisible();
  for (let attempt = 0; attempt < 4; attempt++)
    await gate.getByRole("button", { name: "1", exact: true }).click();
  await expect(gate.getByRole("alert")).toContainText("noto‘g‘ri");
  for (const digit of "4826")
    await gate.getByRole("button", { name: digit, exact: true }).click();
  await expect(
    page.getByRole("heading", { name: "Farzandlarim", exact: true }),
  ).toBeVisible();
  await expect(page.getByRole("tab", { name: /^Azizbek/ })).toBeVisible();
  await page.reload();
  await expect(page.getByRole("tab", { name: /^Azizbek/ })).toBeVisible();
});

test("four named children have clear separate monitoring and accessible mobile details", async ({
  page,
  request,
}) => {
  await page.setViewportSize({ width: 390, height: 1000 });
  const familyPhone = phoneNumber();
  await register(page, familyPhone, "Azizbek");
  const first = (await session(page)).selectedChildId;
  const saved = await page.request.post(`/api/children/${first}/events`, {
    headers: writeHeaders,
    data: {
      events: [
        {
          id: "family-first-completion-0001",
          type: "reading",
          storyId: "oy-dosti",
          page: 7,
          complete: true,
        },
      ],
    },
  });
  expect(saved.ok()).toBe(true);
  await grantUnlimitedChildren(request, (await session(page)).user.id);
  await unlock(page);
  for (const name of ["Madina", "Yusuf", "Soliha"]) await addChild(page, name);

  await page.goto("/parent");
  // Each result card carries its own period tabs, so only the roster tablist
  // describes how many children this family has.
  await expect(
    page.getByRole("tablist", { name: "Farzandlar ro‘yxati" }).getByRole("tab"),
  ).toHaveCount(4);
  const aziz = page.getByRole("tab", { name: /^Azizbek/ });
  await expect(aziz).toHaveAttribute("aria-selected", "true");
  await expect(
    page.getByRole("region", { name: "Azizbek natijalari" }),
  ).toContainText("Tugatilgan");

  await page.getByRole("tab", { name: /^Madina/ }).click();
  const madina = page.getByRole("region", { name: "Madina natijalari" });
  await expect(madina).toContainText("Hali kitob boshlanmagan");
  await expect(madina.getByText("Tugatilgan", { exact: true })).toHaveCount(0);
  await expect(
    madina.getByRole("heading", { name: "Madina", exact: true }),
  ).toBeInViewport();
  await axe(page);
  await noOverflow(page);

  await page.goto("/");
  await expect
    .poll(
      async () =>
        (await (await page.request.get("/api/parent/status")).json()).unlocked,
    )
    .toBe(false);
  await page.goto("/parent");
  // Returning from child mode re-engages the parent gate.
  await expect(
    page.getByRole("heading", { name: "Farzandlarim", exact: true }),
  ).toHaveCount(0);
  await expect(
    page.getByRole("dialog", { name: "Ota-onalar paneli" }),
  ).toBeVisible();
  await axe(page);
  await noOverflow(page);
});

test("sign-in and sign-up have distinct routes and confirmed new passwords", async ({
  page,
}) => {
  await page.goto("/account/login");
  await expect(
    page.getByRole("heading", { name: "Akkauntga kirish" }),
  ).toBeVisible();
  await expect(page.getByLabel("Parolni qayta kiriting")).toHaveCount(0);
  await page
    .getByRole("button", { name: "Ro‘yxatdan o‘tish", exact: true })
    .click();
  await expect(page).toHaveURL(/\/account\/register$/);
  await expect(
    page.getByRole("heading", { name: "Yangi akkaunt yaratish" }),
  ).toBeVisible();
  await page.getByLabel("Telefon raqamingiz").fill(phoneNumber());
  await page.getByLabel("Parol", { exact: true }).fill(password);
  await page
    .getByLabel("Parolni qayta kiriting")
    .fill("another-test-only-passphrase");
  await page
    .getByRole("button", { name: "Akkaunt yaratish", exact: true })
    .click();
  await expect(page.getByRole("alert")).toContainText("bir xil");
  // Without a configured client ID the Google control renders nothing.
  await expect(page.getByRole("button", { name: /Google orqali/ })).toHaveCount(
    0,
  );
});

test("reading activity stops in hidden and idle tabs and restarts on interaction", async ({
  page,
}) => {
  await register(page, phoneNumber(), "Faol kitobxon");
  const phases: string[] = [];
  await page.route("**/api/children/*/activity", async (route) => {
    phases.push(route.request().postDataJSON().phase);
    await route.continue();
  });
  await page.clock.install();
  await page.goto("/read/oy-dosti");
  await expect.poll(() => phases.includes("start")).toBe(true);
  await page.clock.fastForward(16000);
  await expect.poll(() => phases.at(-1)).toBe("pulse");

  const visibility = (state: "hidden" | "visible") =>
    page.evaluate((value) => {
      Object.defineProperty(document, "visibilityState", {
        configurable: true,
        get: () => value,
      });
      document.dispatchEvent(new Event("visibilitychange"));
    }, state);
  await visibility("hidden");
  await expect.poll(() => phases.at(-1)).toBe("stop");
  const hiddenCount = phases.length;
  await page.clock.fastForward(60000);
  expect(phases.length).toBe(hiddenCount);

  await visibility("visible");
  await expect.poll(() => phases.at(-1)).toBe("start");
  await page.clock.fastForward(91000);
  await expect.poll(() => phases.at(-1)).toBe("stop");
  await page.keyboard.press("Shift");
  await expect.poll(() => phases.at(-1)).toBe("start");
});

test("the shop form is always visible, “Tanlash” preselects a plan and a second request is blocked", async ({
  page,
}) => {
  const phone = phoneNumber();
  await register(page, phone, "Shop kitobxon");
  await unlock(page);
  await page.goto("/parent/shop");
  await expect(
    page.getByRole("heading", { name: "Obuna va do‘kon" }),
  ).toBeVisible();

  // The form lives next to the cards, so nothing opens a modal.
  const form = page.getByRole("region", { name: "Ariza qoldirish" });
  await expect(form).toBeVisible();
  await expect(page.getByRole("dialog")).toHaveCount(0);
  // The phone comes from the profile and the plan defaults to “Maslahat kerak”.
  await expect(form.getByLabel("Telefon raqam")).toHaveValue(phone);
  const planSelect = form.getByLabel(/^Tarif/);
  await expect(planSelect).toHaveValue("");
  await form.getByLabel(/^Ism/).fill("Aziza");
  await form.getByLabel(/Izoh yoki savol/).fill("E2E shop arizasi");

  // “Tanlash” marks the card, fills the select and moves focus to the form.
  const pick = page
    .getByRole("button", { name: "Tanlash", exact: true })
    .first();
  const cardTitle = (await pick
    .locator("xpath=ancestor::article[1]")
    .locator("h2")
    .textContent())!.trim();
  await pick.click();
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Tanlandi" })).toHaveAttribute(
    "aria-pressed",
    "true",
  );
  expect(await planSelect.inputValue()).not.toBe("");
  await expect(planSelect.locator("option:checked")).toContainText(cardTitle);
  await expect(planSelect).toBeFocused();

  const created = page.waitForResponse(
    (r) =>
      r.url().endsWith("/api/subscribe/request") &&
      r.request().method() === "POST",
  );
  await form.getByRole("button", { name: "Ariza yuborish" }).click();
  const response = await created;
  expect(response.status()).toBe(201);
  expect(response.request().postDataJSON()).toMatchObject({
    plan: expect.any(String),
    name: "Aziza",
    contact: phone,
    note: "E2E shop arizasi",
  });
  await expect(form.getByRole("status")).toContainText(
    "Arizangiz qabul qilindi, admin tez orada bog‘lanadi",
  );

  // A second request is blocked: the whole form is locked after success.
  await expect(form.getByRole("button", { name: "Yuborildi" })).toBeDisabled();
  await expect(form.getByLabel("Telefon raqam")).toBeDisabled();
  await expect(planSelect).toBeDisabled();
});

test("a parent can send an advice request without choosing a plan", async ({
  page,
}) => {
  const phone = phoneNumber();
  await register(page, phone, "Maslahat kitobxon");
  await unlock(page);
  await page.goto("/parent/shop");
  const form = page.getByRole("region", { name: "Ariza qoldirish" });
  await form.getByLabel(/Izoh yoki savol/).fill("Qaysi tarif mos keladi?");

  const created = page.waitForResponse((r) =>
    r.url().endsWith("/api/subscribe/request"),
  );
  await form.getByRole("button", { name: "Ariza yuborish" }).click();
  const response = await created;
  expect(response.status()).toBe(201);
  expect(response.request().postDataJSON().plan).toBe("");
  await expect(form.getByRole("status")).toContainText(
    "Arizangiz qabul qilindi",
  );

  // The backend refuses a duplicate advice request from the same account.
  const again = await page.request.post("/api/subscribe/request", {
    headers: writeHeaders,
    data: { plan: "", contact: phone, note: "yana bir marta" },
  });
  expect(again.status()).toBe(409);
});

test("the request form sits beside the plans on desktop and below them on mobile", async ({
  page,
}) => {
  await register(page, phoneNumber(), "Joylashuv kitobxon");
  await unlock(page);
  await page.goto("/parent/shop");
  const form = page.getByRole("region", { name: "Ariza qoldirish" });
  const cards = page.locator("article");
  await expect(form).toBeVisible();
  await expect(
    page.getByRole("button", { name: "Tanlash", exact: true }).first(),
  ).toBeVisible();

  await page.setViewportSize({ width: 1280, height: 900 });
  const desktopForm = (await form.boundingBox())!;
  const desktopCard = (await cards.first().boundingBox())!;
  expect(desktopForm.x).toBeGreaterThanOrEqual(
    desktopCard.x + desktopCard.width,
  );
  await axe(page);
  await noOverflow(page);

  await page.setViewportSize({ width: 390, height: 844 });
  const mobileForm = (await form.boundingBox())!;
  const mobileCard = (await cards.last().boundingBox())!;
  expect(mobileForm.y).toBeGreaterThanOrEqual(mobileCard.y + mobileCard.height);
  await axe(page);
  await noOverflow(page);
});
