/*
 * The app's chrome on a phone: no top bar, one bar at the bottom. On a note it holds the sidebar, the sync state, the
 * note's actions and New note, sitting on the on-screen keyboard while someone writes. On the note list, Trash and
 * Agent access it holds the sidebar and New note. Desktop and tablets keep the top bar, the hover actions and the
 * status line.
 */
import { expect, test, type Locator, type Page } from "@playwright/test";
import { createNote, editor, markReturning } from "./notes-helpers";

const TOUCH_TARGET = 44;
const PHONE = { isMobile: true, hasTouch: true, deviceScaleFactor: 3 };

const bar = (page: Page) => page.locator('[data-slot="thumb-bar"]');
const pageBar = (page: Page) => page.locator('[data-slot="page-bar"]');
const appBar = (page: Page) => page.locator('[data-slot="app-bar"]');
const hoverActions = (page: Page) => page.locator('[data-slot="note-actions"]');
const hud = (page: Page) => page.locator('[data-slot="note-hud"]');
const drawer = (page: Page) => page.getByRole("dialog", { name: "Sidebar", exact: true });

const box = (locator: Locator) =>
  locator.evaluate((element) => {
    const rect = element.getBoundingClientRect();
    return { left: rect.left, right: rect.right, top: rect.top, bottom: rect.bottom, width: rect.width, height: rect.height };
  });

/*
 * Where the bottom of the page's window is, in the coordinates the bar is measured in. WebKit measures from the visual
 * viewport, which it may have scrolled a little to show the caret, so the window's height alone is not it.
 */
const windowBottom = (page: Page) =>
  page.evaluate(() => {
    const probe = document.createElement("div");
    probe.style.cssText = "position: fixed; bottom: 0; left: 0; width: 1px; height: 0; pointer-events: none";
    document.body.append(probe);
    const bottom = probe.getBoundingClientRect().top;
    probe.remove();
    return bottom;
  });

async function expectBarBottomAt(page: Page, above = 0) {
  await expect(async () => {
    expect(Math.abs((await box(bar(page))).bottom - ((await windowBottom(page)) - above))).toBeLessThan(1);
  }).toPass({ timeout: 3000 });
}

/* A note long enough to scroll, with the caret on its last line. */
async function longNote(page: Page) {
  await createNote(page);
  const lines = Array.from({ length: 40 }, (_, i) => `line ${i + 1}`).join("\n");
  await editor(page).fill(lines);
  await editor(page).press("ControlOrMeta+End");
}

async function expectOneBar(page: Page) {
  await expect(bar(page)).toBeVisible();
  await expect(appBar(page)).toBeHidden();
  await expect(hoverActions(page)).toBeHidden();
  await expect(hud(page)).toBeHidden();
  // Only one toolbar is left for a screen reader too.
  await expect(page.getByRole("toolbar")).toHaveCount(1);
}

/* The caret's line is on screen, above the bar. */
async function expectCaretAboveBar(page: Page) {
  await expect(async () => {
    const caret = await box(page.locator(".cm-cursor").first());
    const top = await box(bar(page));
    expect(caret.height).toBeGreaterThan(0);
    expect(caret.top).toBeGreaterThanOrEqual(0);
    expect(caret.bottom).toBeLessThanOrEqual(top.top);
  }).toPass({ timeout: 3000 });
}

for (const viewport of [{ width: 360, height: 780 }, { width: 390, height: 844 }]) {
  test.describe(`a phone at ${viewport.width}x${viewport.height}`, () => {
    test.use({ ...PHONE, viewport });

    test("shows one bar, at the bottom, and the note starts at the top", async ({ page }) => {
      await createNote(page);
      await editor(page).fill("thu 10 dec");
      await expectOneBar(page);

      const first = await box(page.locator(".cm-line").first());
      expect(first.top).toBeLessThanOrEqual(24);

      const at = await box(bar(page));
      expect(at.height).toBeGreaterThanOrEqual(52);
      await expectBarBottomAt(page);
      expect(Math.round(at.left)).toBe(0);
      expect(Math.round(at.right)).toBe(viewport.width);
      // The sync state the status line showed is in the bar.
      await expect(bar(page).getByRole("status", { name: "Sync status", exact: true })).toHaveText("Local only");
    });

    test("every button in the bar is fingertip sized, in the design's order", async ({ page }) => {
      await createNote(page);
      const buttons = bar(page).getByRole("button");
      // The sync action joins once the sign-in state is known.
      await expect
        .poll(() => buttons.evaluateAll((all) => all.map((button) => button.getAttribute("aria-label"))))
        .toEqual(["Toggle sidebar", "Preview Markdown", "Open Agent access", "Sign in to sync", "New note"]);
      for (const button of await buttons.all()) {
        const size = await box(button);
        expect(size.width).toBeGreaterThanOrEqual(TOUCH_TARGET);
        expect(size.height).toBeGreaterThanOrEqual(TOUCH_TARGET);
      }
    });
  });
}

test.describe("on a phone, the bar's buttons", () => {
  test.use({ ...PHONE, viewport: { width: 360, height: 780 } });

  test("Preview toggles the preview", async ({ page }) => {
    await createNote(page);
    await editor(page).fill("# Groceries");
    await bar(page).getByRole("button", { name: "Preview Markdown", exact: true }).click();
    await expect(page.getByRole("article", { name: "Note preview" })).toBeVisible();
    const back = bar(page).getByRole("button", { name: "Back to editing", exact: true });
    await expect(back).toHaveAttribute("aria-pressed", "true");
    await back.click();
    await expect(page.getByRole("article", { name: "Note preview" })).toBeHidden();
    await expect(editor(page)).toBeVisible();
  });

  test("Agent access opens", async ({ page }) => {
    await createNote(page);
    await bar(page).getByRole("button", { name: "Open Agent access", exact: true }).click();
    await expect(page.getByRole("dialog", { name: "Agent access", exact: true })).toBeVisible();
  });

  test("Sync asks to sign in", async ({ page }) => {
    await createNote(page);
    await bar(page).getByRole("button", { name: "Sign in to sync", exact: true }).click();
    await expect(page.getByRole("dialog", { name: "Sign in to sync", exact: true })).toBeVisible();
  });

  test("New note opens a new note", async ({ page }) => {
    const first = await createNote(page);
    await editor(page).fill("The first note.");
    await bar(page).getByRole("button", { name: "New note", exact: true }).click();
    await expect(page).not.toHaveURL(new RegExp(`/${first}$`));
    await expect(editor(page).locator(".cm-placeholder")).toBeVisible();
    await expectOneBar(page);
  });

  test("the sidebar opens, with Settings and Theme at its foot", async ({ page }) => {
    await createNote(page);
    await bar(page).getByRole("button", { name: "Toggle sidebar", exact: true }).click();
    await expect(drawer(page)).toBeVisible();
    const foot = drawer(page).locator('[data-slot="sidebar-footer"]');
    for (const name of ["Settings", "Toggle theme"]) {
      const button = foot.getByRole("button", { name, exact: true });
      await expect(button).toBeVisible();
      const size = await box(button);
      expect(size.width).toBeGreaterThanOrEqual(TOUCH_TARGET);
      expect(size.height).toBeGreaterThanOrEqual(TOUCH_TARGET);
    }
    await foot.getByRole("button", { name: "Toggle theme", exact: true }).click();
    await expect(page.locator("html")).toHaveAttribute("data-theme", "dark");
    await foot.getByRole("button", { name: "Settings", exact: true }).click();
    await expect(page.getByRole("dialog", { name: "Settings" })).toBeVisible();
  });
});

test.describe("on a phone, while someone types", () => {
  test.use({ ...PHONE, viewport: { width: 360, height: 780 } });

  test("the bar mutes, its buttons stay as they are, and it returns after a pause", async ({ page }) => {
    await createNote(page);
    await page.keyboard.type("Typing mutes the bar.", { delay: 20 });
    await expect(bar(page)).toHaveAttribute("data-muted", "true");
    await expect(bar(page)).toBeVisible();
    // The status goes to half strength; the buttons don't fade.
    const status = bar(page).getByRole("status", { name: "Sync status", exact: true }).locator("..");
    await expect(status).toHaveCSS("opacity", "0.5");
    for (const button of await bar(page).getByRole("button").all()) await expect(button).toHaveCSS("opacity", "1");
    await expect(bar(page)).not.toHaveAttribute("data-muted", "true", { timeout: 3500 });
    await expect(status).toHaveCSS("opacity", "1");
  });

  test("under reduced motion it changes without a transition", async ({ page }) => {
    await page.emulateMedia({ reducedMotion: "reduce" });
    await createNote(page);
    await expect(bar(page)).toHaveCSS("transition-duration", "0s");
    await editor(page).fill("Typed");
    await expect(bar(page)).toHaveAttribute("data-muted", "true");
  });
});

test.describe("on a phone, a toast", () => {
  test.use({ ...PHONE, viewport: { width: 360, height: 780 } });

  test("rises above the bar instead of covering it", async ({ page }) => {
    await createNote(page);
    // Show changes, by its shortcut: an ordinary note says why it has none.
    await page.keyboard.press("Control+Alt+KeyY");
    const toast = page.getByRole("region", { name: "Notifications" }).getByText(/^Changes are kept for connected notes/);
    await expect(toast).toBeVisible();
    await expect(async () => {
      const region = await box(page.locator('[data-slot="toast-viewport"]'));
      expect(region.bottom).toBeLessThanOrEqual((await box(bar(page))).top + 1);
    }).toPass({ timeout: 3000 });
  });
});

test.describe("on a phone with the keyboard open", () => {
  test.use({ ...PHONE, viewport: { width: 360, height: 780 } });
  test.beforeEach(({ browserName }) => {
    // Playwright's WebKit is the desktop engine dressed as a phone: once the page scrolls it takes 10px of scrollbar
    // gutter out of the visual viewport, which no phone does, and every bottom edge reads 10px off.
    test.skip(browserName === "webkit", "WebKit's emulated visual viewport has scrollbar gutters");
  });

  test("the bar sits on the keyboard and the caret stays above it, when the page shrinks (Chrome)", async ({ page }) => {
    await longNote(page);
    await expectCaretAboveBar(page);
    // interactive-widget=resizes-content: the keyboard takes the bottom of the window away from the page.
    await page.setViewportSize({ width: 360, height: 500 });
    await expectBarBottomAt(page);
    expect(await page.evaluate(() => window.innerHeight)).toBe(500);
    await expectCaretAboveBar(page);
    // The actions are still one tap away while writing.
    await bar(page).getByRole("button", { name: "Preview Markdown", exact: true }).click();
    await expect(page.getByRole("article", { name: "Note preview" })).toBeVisible();
  });

  test("the bar moves up by what the keyboard covers, when the keyboard lays over the page (Safari)", async ({ page }) => {
    // Safari keeps the layout viewport and shrinks the visual one. A stand-in visual viewport plays that part.
    await page.addInitScript(() => {
      const fake = new EventTarget() as EventTarget & { height: number; width: number; offsetTop: number; scale: number };
      Object.assign(fake, { height: window.innerHeight, width: window.innerWidth, offsetTop: 0, scale: 1 });
      Object.defineProperty(window, "visualViewport", { configurable: true, get: () => fake });
    });
    await longNote(page);
    await expectBarBottomAt(page);
    await page.evaluate(() => {
      const viewport = window.visualViewport as unknown as EventTarget & { height: number };
      viewport.height = window.innerHeight - 300;
      viewport.dispatchEvent(new Event("resize"));
    });
    await expectBarBottomAt(page, 300);
    // The keyboard closes.
    await page.evaluate(() => {
      const viewport = window.visualViewport as unknown as EventTarget & { height: number };
      viewport.height = window.innerHeight;
      viewport.dispatchEvent(new Event("resize"));
    });
    await expectBarBottomAt(page);
  });
});

test.describe("a phone turned sideways", () => {
  test.use({ ...PHONE, viewport: { width: 844, height: 390 } });

  test("keeps one bar at the bottom, beside the docked sidebar, and the sidebar's foot no taller", async ({ page }) => {
    await createNote(page);
    await expectOneBar(page);
    await expectBarBottomAt(page);
    const at = await box(bar(page));
    const sidebar = page.getByRole("complementary", { name: "Sidebar", exact: true });
    await expect(sidebar).toBeVisible();
    // The docked sidebar has its own toggle, so the bar doesn't repeat it while the sidebar is open.
    await expect(bar(page).getByRole("button", { name: "Toggle sidebar", exact: true })).toHaveCount(0);
    expect(at.left).toBeGreaterThanOrEqual((await box(sidebar)).right - 1);
    // Settings and Theme share the row with Send feedback, so the foot keeps its height.
    const feedback = await box(sidebar.getByRole("link", { name: "Send feedback", exact: true }));
    for (const name of ["Settings", "Toggle theme"]) {
      const button = await box(sidebar.getByRole("button", { name, exact: true }));
      expect(Math.abs(button.top + button.height / 2 - (feedback.top + feedback.height / 2))).toBeLessThan(1);
      expect(button.height).toBeLessThanOrEqual(feedback.height);
    }
  });
});

test.describe("a tablet", () => {
  test.use({ ...PHONE, deviceScaleFactor: 2, viewport: { width: 820, height: 1180 } });

  test("keeps the desktop chrome", async ({ page }) => {
    await createNote(page);
    await expect(bar(page)).toBeHidden();
    await expect(appBar(page)).toBeVisible();
    await expect(hoverActions(page)).toBeVisible();
    await expect(hud(page)).toBeVisible();
  });
});

test("with a mouse, the note keeps the top bar, the hover actions and the status line", async ({ page, isMobile }) => {
  test.skip(isMobile, "needs a pointer that hovers");
  await createNote(page);
  await expect(bar(page)).toBeHidden();
  await expect(appBar(page)).toBeVisible();
  for (const name of ["New note", "Settings", "Toggle theme"]) {
    await expect(appBar(page).getByRole("button", { name, exact: true })).toBeVisible();
  }
  await expect(hoverActions(page)).toBeAttached();
  await expect(hoverActions(page).getByRole("button", { name: "Preview Markdown", exact: true })).toBeAttached();
  await expect(hud(page)).toBeVisible();
  await expect(page.getByRole("status", { name: "Sync status", exact: true })).toHaveText("Local only");
  // Settings and Theme stay in the top bar, not the sidebar's foot.
  await expect(page.locator('[data-slot="sidebar-footer"]').getByRole("button", { name: "Settings", exact: true })).toHaveCount(0);
  // A narrow window with a mouse is still the desktop chrome.
  await page.setViewportSize({ width: 600, height: 800 });
  await expect(bar(page)).toBeHidden();
  await expect(hud(page)).toBeVisible();
});

/* The pages that aren't a note but show the app's chrome. */
const PAGES = [
  { name: "the note list", path: "/", heading: "Monotes" },
  { name: "Trash", path: "/trash", heading: "Trash" },
  { name: "Agent access", path: "/agent-access", heading: "Agent access" },
];

async function openPage(page: Page, path: string, heading: string, baseURL: string | undefined) {
  // Without this, `/` shows the landing page.
  await markReturning(page.context(), baseURL);
  await page.goto(path);
  const title = page.getByRole("heading", { level: 1, name: heading, exact: true });
  await expect(title).toBeVisible();
  return title;
}

for (const viewport of [{ width: 360, height: 780 }, { width: 390, height: 844 }]) {
  test.describe(`a phone at ${viewport.width}x${viewport.height}, away from a note`, () => {
    test.use({ ...PHONE, viewport });

    for (const { name, path, heading } of PAGES) {
      test(`${name} has one bar, at the bottom, with fingertip buttons, and starts at the top`, async ({ page, baseURL }) => {
        const title = await openPage(page, path, heading, baseURL);
        await expect(pageBar(page)).toBeVisible();
        await expect(appBar(page)).toBeHidden();
        await expect(page.getByRole("toolbar")).toHaveCount(1);
        // No empty band where the top bar was: the title is where a note's first line is.
        expect((await box(title)).top).toBeLessThanOrEqual(24);

        const at = await box(pageBar(page));
        expect(at.height).toBeGreaterThanOrEqual(52);
        expect(Math.abs(at.bottom - (await windowBottom(page)))).toBeLessThan(1);
        expect(Math.round(at.left)).toBe(0);
        expect(Math.round(at.right)).toBe(viewport.width);

        // The sidebar and New note, where a note's bar has them.
        const buttons = pageBar(page).getByRole("button");
        await expect
          .poll(() => buttons.evaluateAll((all) => all.map((button) => button.getAttribute("aria-label"))))
          .toEqual(["Toggle sidebar", "New note"]);
        const [toggle, create] = [await box(buttons.first()), await box(buttons.last())];
        expect(toggle.left).toBeLessThan(viewport.width / 2);
        expect(create.right).toBeGreaterThan(viewport.width / 2);
        for (const button of [toggle, create]) {
          expect(button.width).toBeGreaterThanOrEqual(TOUCH_TARGET);
          expect(button.height).toBeGreaterThanOrEqual(TOUCH_TARGET);
        }
      });
    }

    test("the note list's end scrolls clear of the bar", async ({ page, baseURL }) => {
      await page.setViewportSize({ width: viewport.width, height: 520 });
      await openPage(page, "/", "Monotes", baseURL);
      await page.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight));
      const about = page.getByRole("link", { name: "About Monotes", exact: true });
      await expect(async () => {
        expect((await box(about)).bottom).toBeLessThanOrEqual((await box(pageBar(page))).top);
      }).toPass({ timeout: 3000 });
    });
  });
}

test.describe("on a phone, away from a note, the bar's buttons", () => {
  test.use({ ...PHONE, viewport: { width: 360, height: 780 } });

  for (const { name, path, heading } of PAGES) {
    test(`work on ${name}: the sidebar opens with Settings and Theme, and New note opens a note`, async ({ page, baseURL }) => {
      // Someone who has seen the welcome before, so the new note opens straight to writing.
      await page.addInitScript(() => localStorage.setItem("monotes-welcome-dismissed", "true"));
      await openPage(page, path, heading, baseURL);
      await pageBar(page).getByRole("button", { name: "Toggle sidebar", exact: true }).click();
      await expect(drawer(page)).toBeVisible();
      const foot = drawer(page).locator('[data-slot="sidebar-footer"]');
      for (const control of ["Settings", "Toggle theme"]) {
        await expect(foot.getByRole("button", { name: control, exact: true })).toBeVisible();
      }
      await page.keyboard.press("Escape");
      await expect(drawer(page)).toBeHidden();

      await pageBar(page).getByRole("button", { name: "New note", exact: true }).click();
      await expect(page).toHaveURL(/\/[a-zA-Z0-9_-]{6,}$/);
      // The new note brings its own bar, still the only one.
      await expect(editor(page)).toBeVisible();
      await expect(bar(page)).toBeVisible();
      await expect(pageBar(page)).toHaveCount(0);
      await expect(page.getByRole("toolbar")).toHaveCount(1);
    });
  }
});

test.describe("a phone turned sideways, away from a note", () => {
  test.use({ ...PHONE, viewport: { width: 844, height: 390 } });

  test("keeps one bar at the bottom, beside the docked sidebar", async ({ page, baseURL, browserName }) => {
    await openPage(page, "/trash", "Trash", baseURL);
    await expect(pageBar(page)).toBeVisible();
    await expect(appBar(page)).toBeHidden();
    const at = await box(pageBar(page));
    // Playwright's WebKit takes a scrollbar gutter out of the visual viewport of a page that scrolls, which reads as
    // a 10px keyboard (see "on a phone with the keyboard open").
    if (browserName !== "webkit") expect(Math.abs(at.bottom - (await windowBottom(page)))).toBeLessThan(1);
    const sidebar = page.getByRole("complementary", { name: "Sidebar", exact: true });
    await expect(sidebar).toBeVisible();
    expect(at.left).toBeGreaterThanOrEqual((await box(sidebar)).right - 1);
    // The docked sidebar has its own toggle.
    await expect(pageBar(page).getByRole("button")).toHaveCount(1);
    await expect(pageBar(page).getByRole("button", { name: "New note", exact: true })).toBeVisible();
  });
});

test.describe("a tablet, away from a note", () => {
  test.use({ ...PHONE, deviceScaleFactor: 2, viewport: { width: 820, height: 1180 } });

  test("keeps the top bar", async ({ page, baseURL }) => {
    for (const { path, heading } of PAGES) {
      await openPage(page, path, heading, baseURL);
      await expect(appBar(page)).toBeVisible();
      await expect(pageBar(page)).toBeHidden();
    }
  });
});

test("with a mouse, the note list, Trash and Agent access keep the top bar", async ({ page, baseURL, isMobile }) => {
  test.skip(isMobile, "needs a pointer that hovers");
  for (const { path, heading } of PAGES) {
    const title = await openPage(page, path, heading, baseURL);
    await expect(pageBar(page)).toBeHidden();
    await expect(appBar(page)).toBeVisible();
    for (const name of ["New note", "Settings", "Toggle theme"]) {
      await expect(appBar(page).getByRole("button", { name, exact: true })).toBeVisible();
    }
    // The title still starts below the top bar.
    expect((await box(title)).top).toBeGreaterThanOrEqual((await box(appBar(page))).bottom);
  }
});
