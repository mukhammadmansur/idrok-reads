import { test, expect, type Page } from "@playwright/test";

/**
 * Regression cover for the world picker: choosing a world in «O‘qish muhiti»
 * has to survive a reload, on the guest profile and on a signed-in child.
 *
 * The API still names the forest world `magic` (its id predates the rename), so
 * a signed-in reload reads the choice straight back from the server. Folding
 * that id onto the shipped one is what keeps `data-theme`, the world stage and
 * the highlighted card in sync — see `normalizeProgress`.
 */
const password = "browser-fixture-only-long-passphrase";
const phoneNumber = () =>
  `+9989${Math.floor(10000000 + Math.random() * 89999999)}`;

const guestSeed = () => {
  if (!localStorage.getItem("iqro.local_profiles.v1")) {
    localStorage.setItem(
      "iqro.local_profiles.v1",
      JSON.stringify([
        {
          id: "persistence-guest",
          name: "Kitobxon",
          avatarId: "sun",
          createdAt: "2026-11-01T10:00:00.000Z",
          progress: { version: 1, reading: {}, quizzes: {}, theme: "classic" },
          activeReadingSeconds: 0,
        },
      ]),
    );
    localStorage.setItem(
      "iqro.active_local_profile_id.v1",
      "persistence-guest",
    );
  }
};

const freeThemes = [
  { id: "classic", name: "Oddiy kitob" },
  { id: "forest", name: "O‘rmon olami" },
  { id: "cyber", name: "Kosmos olami" },
  { id: "pirate", name: "Qaroqchilar dengizi" },
] as const;

async function pickTheme(page: Page, name: string) {
  await page.getByRole("button", { name: /O‘qish muhiti:|Muhit:/ }).click();
  const dialog = page.getByRole("dialog", { name: "O‘qish muhiti" });
  await expect(dialog).toBeVisible();
  await dialog.getByRole("button", { name: new RegExp(name) }).click();
  await expect(dialog).not.toBeVisible();
}

/** Clicks a world and waits until the server really stored it. */
async function pickAndSyncTheme(page: Page, name: string) {
  const stored = page
    .waitForResponse(
      (response) =>
        response.url().includes("/events") &&
        response.request().method() === "POST" &&
        response.ok(),
      { timeout: 20000 },
    )
    .catch(() => null);
  await pickTheme(page, name);
  return stored;
}

async function expectSelectedTheme(page: Page, id: string, name: string) {
  await expect(page.locator("html")).toHaveAttribute("data-theme", id);
  await page.getByRole("button", { name: /O‘qish muhiti:|Muhit:/ }).click();
  const dialog = page.getByRole("dialog", { name: "O‘qish muhiti" });
  await expect(dialog).toBeVisible();
  const card = dialog.getByRole("button", { name: new RegExp(name) });
  await expect(card).toHaveAttribute("aria-pressed", "true");
  await page.keyboard.press("Escape");
  await expect(dialog).not.toBeVisible();
}

async function signUp(page: Page, phone: string) {
  await page.goto("/account/register");
  await page.getByLabel("Telefon raqamingiz").fill(phone);
  await page.getByLabel("Parol", { exact: true }).fill(password);
  await page.getByLabel("Parolni qayta kiriting").fill(password);
  await page
    .getByRole("button", { name: "Akkaunt yaratish", exact: true })
    .click();
  await expect(
    page.getByRole("heading", { name: "Birinchi profilni qo‘shing" }),
  ).toBeVisible({ timeout: 20000 });
}

/** Registers a parent plus the first child, then lands in child mode. */
async function register(page: Page, phone: string) {
  await signUp(page, phone);
  await expect(async () => {
    const field = page.getByLabel("Farzandingizning ismi");
    if (await field.isVisible()) {
      await field.fill("Sinovchi");
      const submit = page.getByRole("button", {
        name: "Profilni yaratish",
        exact: true,
      });
      await expect(submit).toBeEnabled();
      await submit.click({ timeout: 5000 });
    }
    await expect(page).toHaveURL(/127\.0\.0\.1:5173\/$/);
  }).toPass({ timeout: 30000 });
}

test("a guest keeps every free world across a reload", async ({ page }) => {
  await page.addInitScript(guestSeed);
  await page.goto("/");
  for (const theme of freeThemes) {
    await pickTheme(page, theme.name);
    await expect(page.locator("html")).toHaveAttribute("data-theme", theme.id);
    await page.reload();
    await expectSelectedTheme(page, theme.id, theme.name);
  }
});

test("a signed-in child keeps the forest world across a reload", async ({
  page,
}) => {
  await register(page, phoneNumber());
  await page.goto("/");

  const stored = await pickAndSyncTheme(page, "O‘rmon olami");
  expect(stored, "the world choice never reached the API").not.toBeNull();
  // The server answers with its own id for this world; the app must fold it.
  const payload = await stored!.json();
  expect(payload.progress.theme).toBe("magic");
  await expect(page.locator("html")).toHaveAttribute("data-theme", "forest");

  await page.reload();
  await expectSelectedTheme(page, "forest", "O‘rmon olami");

  // A second reload, as if the child closed and reopened the app.
  await page.goto("/parent");
  await page.goto("/");
  await expect(page.locator("html")).toHaveAttribute("data-theme", "forest");
});

test("every free world survives a signed-in reload, not just the forest", async ({
  page,
}) => {
  await register(page, phoneNumber());
  for (const theme of freeThemes) {
    await page.goto("/");
    await pickAndSyncTheme(page, theme.name);
    await page.reload();
    await expect(page.locator("html")).toHaveAttribute("data-theme", theme.id);
  }
});

test("a world saved under the retired id is folded back on load", async ({
  page,
}) => {
  await page.addInitScript(() => {
    localStorage.setItem(
      "iqro.local_profiles.v1",
      JSON.stringify([
        {
          id: "legacy-guest",
          name: "Kitobxon",
          avatarId: "sun",
          createdAt: "2026-11-01T10:00:00.000Z",
          progress: { version: 1, reading: {}, quizzes: {}, theme: "magic" },
          activeReadingSeconds: 0,
        },
      ]),
    );
    localStorage.setItem("iqro.active_local_profile_id.v1", "legacy-guest");
  });
  await page.goto("/");
  await expect(page.locator("html")).toHaveAttribute("data-theme", "forest");
  await page.reload();
  await expect(page.locator("html")).toHaveAttribute("data-theme", "forest");
  expect(
    await page.evaluate(
      () =>
        JSON.parse(localStorage.getItem("iqro.local_profiles.v1") ?? "[]")[0]
          .progress.theme,
    ),
  ).toBe("forest");
});

test("the forest card shows the squirrel, and no card shows the retired owl", async ({
  page,
}) => {
  await page.addInitScript(guestSeed);
  await page.goto("/");
  await page.getByRole("button", { name: /O‘qish muhiti:|Muhit:/ }).click();
  const dialog = page.getByRole("dialog", { name: "O‘qish muhiti" });
  await expect(dialog).toBeVisible();
  const forest = dialog.getByRole("button", { name: /O‘rmon olami/ });
  await expect(forest.locator("img")).toHaveAttribute(
    "src",
    /mascot-squirrel\.jpg$/,
  );
  const sources = await dialog
    .locator("img")
    .evaluateAll((images) =>
      images.map((image) => image.getAttribute("src") ?? ""),
    );
  expect(sources.some((src) => /owl|magic|wizard/.test(src))).toBe(false);
  // Every mascot tile really paints — a retired file would leave a broken img.
  await expect
    .poll(async () =>
      dialog
        .locator("img")
        .evaluateAll(
          (images) =>
            images.filter(
              (image) => !image.complete || image.naturalWidth === 0,
            ).length,
        ),
    )
    .toBe(0);
});
