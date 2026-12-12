import { execFileSync } from "node:child_process";
import { resolve } from "node:path";
import { expect, test, type Page } from "@playwright/test";

// Content pipeline smoke tests: a book created in the staff panel must
// reach the public site without a rebuild, and staff grants ("Ruxsatlar")
// must open a single book for one family. Runs against the throwaway
// SQLite file from playwright.config.ts.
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
}

// Each test needs its own slug: the throwaway database lives for the whole
// run, so a fixed slug would hit the duplicate-slug guard in the second test.
const newBook = () => {
  const suffix = Math.floor(1000 + Math.random() * 9000);
  return {
    title: `E2E yangi kitob ${suffix}`,
    slug: `e2e-yangi-kitob-${suffix}`,
    content: JSON.stringify(
      {
        pages: [
          { text: "Birinchi sahifa matni.", image: "", alt: "" },
          { text: "Ikkinchi sahifa matni.", image: "", alt: "" },
        ],
        quiz: [
          {
            id: "e2e-1",
            prompt: "E2E savol?",
            options: ["A", "B"],
            answer: 1,
            explanation: "",
          },
        ],
      },
      null,
      2,
    ),
  };
};

// The machine these smoke tests run on is slow and the boot now waits for the
// content API, so assertions get a generous budget.
test.setTimeout(180_000);
const check = expect.configure({ timeout: 30_000 });

async function fillNewBook(page: Page, book: ReturnType<typeof newBook>) {
  await page.getByRole("button", { name: "Yangi kitob" }).click();
  const editor = page.locator("form");
  // Roles, not labels: a wrapping <label> also contains the control's own text
  // (option list, textarea value), which getByLabel would fold into the name.
  await editor.getByRole("textbox", { name: "Nom", exact: true }).fill(book.title);
  await editor.getByRole("textbox", { name: "Slug", exact: true }).fill(book.slug);
  await editor
    .getByRole("textbox", { name: "Muallif", exact: true })
    .fill("Aziza Karimova");
  await editor
    .getByRole("textbox", { name: "Kategoriya", exact: true })
    .fill("Ertak");
  await editor.getByRole("spinbutton", { name: "Minimal yosh" }).fill("5");
  await editor.getByRole("spinbutton", { name: "Maksimal yosh" }).fill("9");
  await editor
    .getByRole("spinbutton", { name: "O‘qish vaqti (daqika)" })
    .fill("4");
  await editor
    .getByRole("textbox", { name: "Tavsif", exact: true })
    .fill("E2E tavsifi.");
  // An <input list=...> exposes the combobox role, not textbox.
  await editor
    .getByRole("combobox", { name: "Muqova (URL yoki mavjud rasm)" })
    .fill("/art/worlds/cover-oy-dosti-v2.webp");
  await editor.getByRole("combobox", { name: "Nashr holati" }).selectOption("published");
  await editor
    .getByRole("textbox", { name: "Sahifalar va savollar (JSON)" })
    .fill(book.content);
}

test.beforeEach(async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
});

test("a book published in the panel reaches the site without a rebuild", async ({
  page,
  browser,
}) => {
  const book = newBook();
  await openControl(page, phoneNumber());
  await page.getByRole("tab", { name: "Kitoblar" }).click();
  await fillNewBook(page, book);
  await page.getByRole("button", { name: "Saqlash" }).click();
  await check(page.getByRole("status")).toHaveText("Kitob yaratildi.");
  await check(page.getByRole("row", { name: book.title })).toBeVisible();

  // A different family opens the book on the public site: the content came
  // from the API, so no rebuild was needed.
  const context = await browser.newContext({ reducedMotion: "reduce" });
  const reader = await context.newPage();
  await registerViaApi(reader, phoneNumber());
  const child = await reader.request.post("/api/children", {
    headers: writeHeaders,
    data: { name: "Ali", avatar: "sun" },
  });
  expect(child.status()).toBe(201);
  await reader.goto(`/story/${book.slug}`);
  await check(reader.getByRole("heading", { name: book.title })).toBeVisible();
  await check(reader.getByText("2 sahifa")).toBeVisible();
  await check(reader.getByText("5–9 yosh")).toBeVisible();
  await context.close();
});

test("staff searches, archives and deletes a book", async ({ page }) => {
  const book = newBook();
  await openControl(page, phoneNumber());
  await page.getByRole("tab", { name: "Kitoblar" }).click();
  await fillNewBook(page, book);
  await page.getByRole("button", { name: "Saqlash" }).click();
  await check(page.getByRole("status")).toHaveText("Kitob yaratildi.");

  // Search narrows the list to the new book.
  await page.getByLabel("Kitob qidirish").fill(book.slug);
  const row = page.getByRole("row", { name: book.title });
  await check(row).toBeVisible();
  await check(row).toContainText("Nashrda");
  await page.getByLabel("Holat", { exact: true }).selectOption("archived");
  await check(page.getByText("Kitob topilmadi.")).toBeVisible();
  await page.getByLabel("Holat", { exact: true }).selectOption("");
  await check(row).toBeVisible();

  // Archive hides it from the public API but keeps it editable.
  await row.getByRole("button", { name: "Tahrirlash" }).click();
  await page.getByRole("button", { name: "Arxivlash" }).click();
  await check(page.getByRole("status")).toHaveText("Kitob arxivlandi.");
  const library = await (await page.request.get("/api/content")).json();
  expect(
    library.stories.some((story: { slug: string }) => story.slug === book.slug),
  ).toBe(false);
  await page.getByLabel("Holat", { exact: true }).selectOption("archived");
  await check(page.getByRole("row", { name: book.title })).toContainText(
    "Arxivlangan",
  );

  // Deleting asks for confirmation and removes the row for good.
  page.once("dialog", (dialog) => void dialog.accept());
  await page.getByRole("button", { name: "O‘chirish" }).click();
  await check(page.getByText("Kitob topilmadi.")).toBeVisible();
  await page.getByLabel("Holat", { exact: true }).selectOption("");
  await page.getByLabel("Kitob qidirish").fill(book.slug);
  await check(page.getByText("Kitob topilmadi.")).toBeVisible();
});

test("staff grants and revokes a single book for one family", async ({
  page,
  request,
}) => {
  // The family has no subscription at all.
  const parentPhone = phoneNumber();
  const registered = await request.post("/api/auth/register", {
    headers: writeHeaders,
    data: { phone: parentPhone, password },
  });
  expect(registered.status()).toBe(200);
  const before = await (await request.get("/api/session")).json();
  expect(before.subscription).toBeNull();
  expect(before.entitlements.stories).toEqual([]);

  await openControl(page, phoneNumber());
  await page.getByRole("tab", { name: "Foydalanuvchilar" }).click();
  await page.getByLabel("Foydalanuvchi qidirish").fill(parentPhone);
  const row = page.getByRole("row", { name: parentPhone });
  await check(row).toBeVisible();

  // «Kitobni ochish» is a row button: the dialog opens with the defaults
  // (Kitob + 30 kun) already picked, so choosing a book and saving is it.
  await row.getByRole("button", { name: "Kitobni ochish" }).click();
  const dialog = page.getByRole("dialog", { name: "Kitobni ochish" });
  await check(dialog).toBeVisible();
  await dialog.getByLabel("Ochiladigan obyekt").selectOption("kitty-bogi");
  await check(
    dialog.getByRole("group", { name: "Kitob muddati" }).getByRole("button", {
      name: "30 kun",
    }),
  ).toHaveAttribute("aria-pressed", "true");
  await dialog.getByRole("button", { name: "Ochish" }).click();
  await check(dialog.getByRole("status")).toHaveText("Kitob ochildi.");

  const revoke = dialog.getByRole("button", {
    name: "Kitty va Sehrli Bog‘ ruxsatini bekor qilish",
  });
  await check(revoke).toBeVisible();
  // The open list shows the 30-day runway the grant was given.
  await check(dialog.getByText(/gacha/)).toBeVisible();

  // The grant works without any subscription.
  const granted = await (await request.get("/api/session")).json();
  expect(granted.entitlements.stories).toContain("kitty-bogi");
  expect(granted.subscription).toBeNull();

  await revoke.click();
  await check(dialog.getByRole("status")).toHaveText(
    "«Kitty va Sehrli Bog‘» yopildi.",
  );
  await check(dialog.getByText("Hech narsa ochilmagan.")).toBeVisible();
  const revoked = await (await request.get("/api/session")).json();
  expect(revoked.entitlements.stories).toEqual([]);
});
