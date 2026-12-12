/** Local UI regression check. All API responses and child profiles are fixtures. */
import assert from "node:assert/strict";
import { readFile, mkdir } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { resolve } from "node:path";
import { chromium, expect } from "@playwright/test";
import AxeBuilder from "@axe-core/playwright";
import { createServer } from "vite";

const root = fileURLToPath(new URL("../", import.meta.url));
const captureDir = resolve(
  root,
  process.env.MY_WORLD_CAPTURE_DIR || "docs/visual-review/my-world",
);
const library = JSON.parse(
  await readFile(resolve(root, "django/core/seed/library.json"), "utf8"),
);
const catalog = library.stories.filter((story) => story.status === "published");
const moon = catalog.find((story) => story.slug === "oy-dosti");
assert(moon, "The preview fixture needs the moon story");
const progressFor = (count) => ({
  version: 1,
  theme: "classic",
  quizzes: {},
  reading: Object.fromEntries(
    catalog.slice(0, count).map((story, i) => [
      story.id,
      {
        page: story.pages.length - 1,
        startedAt: "2026-12-01T08:00:00Z",
        completedAt: `2026-12-${String(i + 2).padStart(2, "0")}T08:00:00Z`,
      },
    ]),
  ),
});
const server = await createServer({
  root,
  server: { host: "127.0.0.1", port: 0 },
});
let browser;
let checks = 0;
try {
  await server.listen();
  const baseURL = `http://127.0.0.1:${server.httpServer.address().port}`;
  browser = await chromium.launch({
    ...(process.env.MY_WORLD_BROWSER_EXECUTABLE
      ? { executablePath: process.env.MY_WORLD_BROWSER_EXECUTABLE }
      : {}),
    args: process.env.MY_WORLD_BROWSER_ARGS
      ? JSON.parse(process.env.MY_WORLD_BROWSER_ARGS)
      : ["--no-sandbox"],
    headless: true,
  });
  await mkdir(captureDir, { recursive: true });

  async function open(width, progress = progressFor(5), path = "/") {
    const context = await browser.newContext({
      viewport: { width, height: width > 900 ? 1000 : 844 },
      isMobile: width < 900,
      hasTouch: width < 900,
      deviceScaleFactor: 1,
    });
    await context.addInitScript((progress) => {
      if (localStorage.getItem("iqro.local_profiles.v1")) return;
      localStorage.setItem("iqro.progress.v1", JSON.stringify(progress));
      localStorage.setItem(
        "iqro.local_profiles.v1",
        JSON.stringify([
          {
            id: "preview-child",
            name: "Kitobxon",
            avatarId: "sun",
            createdAt: "2026-12-01T08:00:00Z",
            progress,
            activeReadingSeconds: 0,
          },
        ]),
      );
      localStorage.setItem("iqro.active_local_profile_id.v1", "preview-child");
    }, progress);
    await context.route("**/api/**", async (route) => {
      const path = new URL(route.request().url()).pathname;
      const body =
        path === "/api/content"
          ? library
          : path === "/api/pricing"
            ? { themes: [] }
            : path === "/api/session"
              ? {
                  user: null,
                  children: [],
                  selectedChildId: null,
                  parent: null,
                }
              : path === "/api/videos"
                ? { videos: {} }
                : {};
      await route.fulfill({
        contentType: "application/json",
        body: JSON.stringify(body),
      });
    });
    const page = await context.newPage();
    const errors = [];
    page.on("pageerror", (error) => errors.push(error.message));
    await page.goto(baseURL + path);
    if (path === "/" || path.startsWith("/rewards"))
      await page
        .getByRole("heading", {
          name: "Sening kitobxonlik yo‘ling",
          exact: true,
        })
        .waitFor();
    else if (path.startsWith("/story/"))
      await page.getByRole("heading", { level: 1 }).waitFor();
    else
      await page
        .getByRole("button", { name: "Matn va muhit sozlamalari", exact: true })
        .waitFor();
    await page.evaluate(() => document.fonts.ready);
    return { context, page, errors };
  }
  async function noOverflow(page) {
    const viewportWidth = page.viewportSize().width;
    assert.equal(
      await page.evaluate(
        (width) =>
          document.documentElement.scrollWidth > width + 1 ||
          innerWidth > width + 1,
        viewportWidth,
      ),
      false,
      "No horizontal overflow",
    );
  }
  async function accessible(page) {
    const result = await new AxeBuilder({ page })
      .withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"])
      .analyze();
    const violations = result.violations.filter((item) =>
      ["serious", "critical"].includes(item.impact),
    );
    assert.deepEqual(
      violations.map((item) => ({
        id: item.id,
        nodes: item.nodes.map((node) => node.target),
      })),
      [],
    );
  }

  if (!process.env.MY_WORLD_PRESENTATION_ONLY) {
    for (const width of [320, 390, 768, 1440]) {
      const { context, page, errors } = await open(width);
      const hero = page.locator("header[aria-labelledby='home-title']");
      const shelfSection = page.locator(
        "section[aria-labelledby='my-shelf-title']",
      );
      assert(
        (await hero.boundingBox()).y < (await shelfSection.boundingBox()).y,
        "The reading journey leads the home page",
      );
      await expect(
        hero.getByRole("link", { name: /Hikoya tanlash/ }),
      ).toBeInViewport();
      const books = page.getByRole("button", { name: /javondan olish/ });
      assert.equal(await books.count(), 5);
      assert.equal(
        await page
          .getByRole("heading", { name: "Yosh kitobxon", exact: true })
          .count(),
        1,
      );
      await noOverflow(page);
      for (const button of await books.all())
        assert(
          (await button.boundingBox()).width >= 48,
          "Each spine remains a touch target",
        );
      await page.screenshot({
        path: resolve(captureDir, `shelf-${width}.png`),
        fullPage: true,
        animations: "disabled",
      });
      await accessible(page);
      await books.first().click();
      const dialog = page.getByRole("dialog");
      await dialog.waitFor({ state: "visible" });
      assert.equal(
        await dialog
          .getByRole("link", { name: "O‘qish", exact: true })
          .getAttribute("href"),
        `/read/${catalog[0].slug}`,
      );
      await noOverflow(page);
      await accessible(page);
      assert.equal(
        await books.first().evaluate((el) => getComputedStyle(el).opacity),
        "0",
        "The selected book leaves its shelf place empty",
      );
      await page.screenshot({
        path: resolve(captureDir, `selected-book-${width}.png`),
        fullPage: true,
        animations: "disabled",
      });
      const openedCover = await dialog
        .locator("[data-book-cover]")
        .evaluate(
          (el) => new DOMMatrixReadOnly(getComputedStyle(el).transform).m11,
        );
      assert(openedCover < -0.8, "The cover opens past 150 degrees in 3D");
      const scene = await dialog.locator("[data-book-scene]").boundingBox();
      assert(
        scene.x >= 0 && scene.x + scene.width <= width + 1,
        "The book scene fits the viewport",
      );
      await page.keyboard.press("Escape");
      await dialog.waitFor({ state: "hidden" });
      assert.equal(
        await books
          .first()
          .evaluate((element) => document.activeElement === element),
        true,
        "Escape restores focus to the spine",
      );
      assert.deepEqual(errors, []);
      await books.first().click();
      await dialog.getByRole("button", { name: "Javonga qaytarish" }).click();
      await dialog.waitFor({ state: "hidden" });
      assert.equal(
        await books.first().evaluate((el) => getComputedStyle(el).opacity),
        "1",
        "Returning the book fills its original place",
      );
      checks += 1;
      console.log(`Scenario ${checks} passed`);
      await context.close();
    }

    {
      const { context, page } = await open(390);
      await page
        .getByRole("button", {
          name: new RegExp(`${moon.title} — javondan olish$`),
        })
        .click();
      await page
        .getByRole("dialog")
        .getByRole("link", { name: "O‘qish", exact: true })
        .click();
      await page.waitForURL(`**/read/${moon.slug}`);
      await page
        .getByRole("link", { name: "Javonimga qaytish", exact: true })
        .click();
      await page.waitForURL((url) => url.pathname === "/");
      await expect(
        page.getByRole("button", { name: /javondan olish/ }),
      ).toHaveCount(5);
      const saved = await page.evaluate(
        () =>
          JSON.parse(localStorage.getItem("iqro.local_profiles.v1"))[0]
            .progress,
      );
      assert.equal(
        saved.reading[moon.id].completedAt,
        progressFor(5).reading[moon.id].completedAt,
      );
      await page
        .getByRole("button", {
          name: new RegExp(`${moon.title} — javondan olish$`),
        })
        .click();
      await page
        .getByRole("dialog")
        .getByRole("link", {
          name: "Savollar bilan mustahkamlash",
          exact: true,
        })
        .click();
      await page.waitForURL(`**/quiz/${moon.id}`);
      await page.getByRole("group", { name: "Javobni tanla" }).waitFor();
      checks += 1;
      console.log(`Scenario ${checks} passed`);
      await context.close();
    }

    {
      const { context, page } = await open(320, progressFor(0));
      assert.equal(
        await page.getByRole("button", { name: /javondan olish/ }).count(),
        0,
      );
      await page
        .getByRole("heading", { name: "Birinchi kitobingni kutyapmiz" })
        .waitFor();
      await noOverflow(page);
      await page.screenshot({
        path: resolve(captureDir, "empty-shelf-320.png"),
        fullPage: true,
        animations: "disabled",
      });
      await accessible(page);
      await page
        .getByRole("link", { name: "Birinchi hikoyani tanlash", exact: true })
        .click();
      await page.waitForURL("**/library");
      await page
        .locator(`a[class*="bookCover"][href="/read/${moon.slug}"]`)
        .click();
      await page.waitForURL(`**/read/${moon.slug}`);
      checks += 1;
      console.log(`Scenario ${checks} passed`);
      await context.close();
    }

    {
      const progress = progressFor(0);
      progress.reading[moon.id] = {
        page: moon.pages.length - 1,
        startedAt: "2026-12-01T08:00:00Z",
      };
      const { context, page } = await open(390, progress, `/read/${moon.slug}`);
      await page
        .getByRole("button", { name: "Yakunlash", exact: true })
        .click();
      await page
        .getByRole("heading", { name: "Barakalla, Kitobxon!", exact: true })
        .waitFor();
      await page
        .getByRole("link", { name: "Javonimni ko‘rish", exact: true })
        .click();
      await page.waitForURL((url) => url.pathname === "/");
      await expect(
        page.getByRole("button", { name: /javondan olish/ }),
      ).toHaveCount(1);
      await page.reload();
      await page
        .getByRole("heading", {
          name: "Sening kitobxonlik yo‘ling",
          exact: true,
        })
        .waitFor();
      await expect(
        page.getByRole("button", { name: /javondan olish/ }),
      ).toHaveCount(1);
      checks += 1;
      console.log(`Scenario ${checks} passed`);
      await context.close();
    }

    {
      const { context, page } = await open(390, progressFor(catalog.length));
      assert.equal(
        await page.getByRole("progressbar").count(),
        0,
        "An unreachable fifteen-book target is not promoted",
      );
      await page.getByText("Kitobxonlik bosqichlari", { exact: true }).click();
      await page
        .getByText("Jami 15 ta kitob · yangi kitoblar qo‘shilganda", {
          exact: true,
        })
        .waitFor();
      await noOverflow(page);
      await page.emulateMedia({ reducedMotion: "reduce" });
      await page
        .getByRole("button", { name: /javondan olish/ })
        .first()
        .hover();
      assert.equal(
        await page
          .getByRole("button", { name: /javondan olish/ })
          .first()
          .evaluate((element) => getComputedStyle(element).transform),
        "none",
      );
      await page
        .getByRole("button", { name: /javondan olish/ })
        .first()
        .click();
      const reducedDialog = page.getByRole("dialog");
      assert.equal(
        await reducedDialog
          .locator("[data-book-cover]")
          .evaluate((el) => getComputedStyle(el).animationName),
        "none",
      );
      assert(
        await reducedDialog
          .locator("[data-book-cover]")
          .evaluate(
            (el) =>
              new DOMMatrixReadOnly(getComputedStyle(el).transform).m11 < -0.8,
          ),
      );
      await reducedDialog
        .getByRole("button", { name: "Javonga qaytarish" })
        .click();
      await reducedDialog.waitFor({ state: "hidden" });
      checks += 1;
      console.log(`Scenario ${checks} passed`);
      await context.close();
    }
    {
      const locked = catalog.find(
        (story) =>
          story.premium ||
          story.price > 0 ||
          story.category.toLowerCase() === "premium",
      );
      assert(locked, "The fixture includes a paid story");
      const progress = progressFor(0);
      progress.reading[locked.id] = {
        page: locked.pages.length - 1,
        startedAt: "2026-12-01T08:00:00Z",
        completedAt: "2026-12-02T08:00:00Z",
      };
      const { context, page } = await open(390, progress);
      await page.getByRole("button", { name: /javondan olish/ }).click();
      await page
        .getByRole("dialog")
        .getByRole("link", { name: "O‘qish", exact: true })
        .click();
      await page
        .getByRole("dialog", { name: "Premium olam!", exact: true })
        .waitFor();
      assert.equal(new URL(page.url()).pathname, "/");
      await expect(
        page.getByRole("button", { name: /javondan olish/ }),
      ).toHaveCount(1);
      checks += 1;
      console.log(`Scenario ${checks} passed`);
      await context.close();
    }
    for (const count of [3, 8]) {
      const { context, page } = await open(1440, progressFor(count));
      const shelf = page.locator("[data-capacity]");
      assert.equal(
        await shelf.getAttribute("data-capacity"),
        count === 3 ? "5" : "15",
      );
      assert.equal(
        await shelf.getAttribute("data-shelf-rows"),
        count === 3 ? "1" : "2",
      );
      const box = await shelf.boundingBox();
      assert(
        count === 3 ? box.width <= 480 : box.width > 480,
        "The cabinet grows beyond its starting width",
      );
      await noOverflow(page);
      await page.screenshot({
        path: resolve(
          captureDir,
          count === 3 ? "home-starter-shelf.png" : "home-growing-shelf.png",
        ),
        fullPage: true,
        animations: "disabled",
      });
      await shelf.screenshot({
        path: resolve(
          captureDir,
          count === 3 ? "starter-cabinet.png" : "growing-cabinet.png",
        ),
        animations: "disabled",
      });
      checks += 1;
      console.log(`Scenario ${checks} passed`);
      await context.close();
    }
    {
      const { context, page } = await open(390, progressFor(5), "/rewards");
      await page.waitForURL((url) => url.pathname === "/");
      assert.equal(
        await page
          .getByRole("navigation", { name: "Asosiy menyu" })
          .getByRole("link", { name: "Mening olamim" })
          .count(),
        0,
      );
      await page
        .getByRole("heading", { name: "Mening kitob javonim", exact: true })
        .waitFor();
      checks += 1;
      console.log(`Scenario ${checks} passed`);
      await context.close();
    }
    {
      const progress = progressFor(0);
      progress.reading[moon.id] = {
        page: 2,
        startedAt: "2026-12-01T08:00:00Z",
      };
      const { context, page } = await open(390, progress);
      await page.getByRole("link", { name: /Davom ettirish/ }).click();
      await page.waitForURL(`**/read/${moon.slug}`);
      await expect(
        page.getByRole("progressbar", {
          name: `${moon.title} o‘qish jarayoni`,
        }),
      ).toHaveAttribute("aria-valuenow", "3");
      checks += 1;
      console.log(`Scenario ${checks} passed`);
      await context.close();
    }
  }
  // The same story detail, reader sizing, and completion on a busy illustrated world.
  for (const width of [320, 390, 768, 1440]) {
    const rabbit = catalog.find((story) => story.slug === "soya-quyoncha");
    assert(rabbit && !rabbit.video, "The rabbit fixture has no movie yet");
    const progress = progressFor(0);
    progress.theme = "pirate";
    progress.reading[rabbit.id] = {
      page: rabbit.pages.length - 1,
      startedAt: "2026-12-01T08:00:00Z",
    };
    const { context, page, errors } = await open(
      width,
      progress,
      `/story/${rabbit.slug}`,
    );
    await noOverflow(page);
    await expect(
      page.getByRole("link", { name: "Davom etish", exact: true }),
    ).toBeInViewport();
    await page.screenshot({
      path: resolve(captureDir, `story-detail-${width}.png`),
      fullPage: true,
      animations: "disabled",
    });
    await page.getByRole("link", { name: "Davom etish", exact: true }).click();
    await page
      .getByRole("button", { name: "Yakunlash", exact: true })
      .waitFor();
    await noOverflow(page);
    const readButton = await page
      .getByRole("button", { name: "Yakunlash", exact: true })
      .boundingBox();
    assert(
      readButton.y + readButton.height <= page.viewportSize().height,
      "Reader controls remain on screen",
    );
    await page.screenshot({
      path: resolve(captureDir, `reader-${width}.png`),
      animations: "disabled",
    });
    await page.getByRole("button", { name: "Yakunlash", exact: true }).click();
    const heading = page.getByRole("heading", {
      name: "Barakalla, Kitobxon!",
      exact: true,
    });
    await heading.waitFor();
    await expect(heading).toBeFocused();
    const particles = page.locator("[data-completion-burst] i");
    assert.equal(await particles.count(), 64);
    const firstBurst = await particles.evaluateAll((elements) =>
      elements.map((el) => el.getAttribute("style")).join(";"),
    );
    assert.equal(
      await particles
        .first()
        .evaluate((el) => getComputedStyle(el).animationIterationCount),
      "1",
    );
    await expect(
      page.getByRole("heading", { name: "Video hali qo‘shilmagan" }),
    ).toHaveCount(0);
    await expect(page.locator("iframe")).toHaveCount(0);
    await noOverflow(page);
    await accessible(page);
    await page.screenshot({
      path: resolve(captureDir, `completion-${width}.png`),
      fullPage: true,
      animations: "disabled",
    });
    if (width === 390) {
      await page
        .getByRole("button", { name: "Yana o‘qish", exact: true })
        .click();
      for (let i = 0; i < rabbit.pages.length - 1; i++) {
        await page
          .getByRole("button", { name: "Keyingi", exact: true })
          .click();
        await expect(page.getByRole("progressbar")).toHaveAttribute(
          "aria-valuenow",
          String(i + 2),
        );
        await page.waitForFunction(
          () => !document.querySelector('[class*="animating"]'),
        );
      }
      await page
        .getByRole("button", { name: "Yakunlash", exact: true })
        .click();
      await heading.waitFor();
      await page.waitForTimeout(750);
      await page.screenshot({
        path: resolve(captureDir, "completion-burst-390.png"),
      });
      assert.notEqual(
        await particles.evaluateAll((elements) =>
          elements.map((el) => el.getAttribute("style")).join(";"),
        ),
        firstBurst,
        "A reread receives a fresh celebration pattern",
      );
      await page.emulateMedia({ reducedMotion: "reduce" });
      await expect(page.locator("[data-completion-burst]")).not.toBeVisible();
    }
    await page
      .getByRole("link", { name: "Javonimni ko‘rish", exact: true })
      .click();
    await page
      .getByRole("heading", { name: "Sening kitobxonlik yo‘ling", exact: true })
      .waitFor();
    await expect(
      page.getByRole("button", { name: /javondan olish/ }),
    ).toHaveCount(1);
    await page.screenshot({
      path: resolve(captureDir, `home-pirate-${width}.png`),
      fullPage: true,
      animations: "disabled",
    });
    assert.deepEqual(errors, []);
    await context.close();
    checks++;
    console.log(`Scenario ${checks} passed`);
  }
  console.log(
    `My world: ${checks} browser scenarios passed. Captures: ${captureDir}`,
  );
} finally {
  await browser?.close();
  await server.close();
}
