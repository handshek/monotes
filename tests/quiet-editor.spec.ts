/*
 * The note's chrome: a status line (the HUD) at the bottom of the window, as wide as the note, and the note's actions
 * as icons at the top right of the note. Both go quiet while someone types; neither may get in the editor's way.
 */
import { expect, test, type Locator, type Page } from "@playwright/test";
import { createNote, editor, toastTitle } from "./notes-helpers";

const navbar = (page: Page) => page.locator("nav").filter({ has: page.getByRole("button", { name: "New note", exact: true }) });
const hud = (page: Page) => page.locator('[data-slot="note-hud"]');
const column = (page: Page) => page.locator("main > section");
const toolbar = (page: Page) => page.getByRole("toolbar", { name: "Note actions" });
const icons = (page: Page) => toolbar(page).locator("> div");
const preview = (page: Page) => page.getByRole("article", { name: "Note preview" });
const vimMode = (page: Page) => page.getByRole("status", { name: "Vim mode", exact: true });
const agentAccess = (page: Page) => page.getByRole("dialog", { name: "Agent access", exact: true });
const signIn = (page: Page) => page.getByRole("dialog", { name: "Sign in to sync", exact: true });
const NO_CHANGES = "Changes are kept for connected notes. Connect this note from Agent access.";

const box = (locator: Locator) =>
  locator.evaluate((element) => {
    const rect = element.getBoundingClientRect();
    return { left: rect.left, right: rect.right, top: rect.top, bottom: rect.bottom };
  });

const windowSize = (page: Page) => page.evaluate(() => ({ width: document.documentElement.clientWidth, height: window.innerHeight }));
const scrollY = (page: Page) => page.evaluate(() => window.scrollY);

/* Where the page has come to rest, once the editor has finished following its cursor. */
async function settledScrollY(page: Page) {
  let last = -1;
  await expect.poll(async () => {
    const now = await scrollY(page);
    const still = now === last;
    last = now;
    return still;
  }, { intervals: [150] }).toBe(true);
  return last;
}

/* The HUD is at the bottom of the window, exactly as wide as the note's column and in the same place. */
async function expectHudOnColumn(page: Page) {
  await expect(async () => {
    const [at, note, win] = [await box(hud(page)), await box(column(page)), await windowSize(page)];
    expect(Math.abs(at.left - note.left)).toBeLessThan(1);
    expect(Math.abs(at.right - note.right)).toBeLessThan(1);
    expect(Math.abs(at.bottom - win.height)).toBeLessThan(1);
  }).toPass({ timeout: 3000 });
}

/* The Vim cursor's row is on screen: under the actions and above the HUD. */
async function expectCursorVisible(page: Page) {
  await expect(async () => {
    const cursor = await box(page.locator(".cm-fat-cursor").first());
    expect(cursor.top).toBeGreaterThanOrEqual((await box(toolbar(page))).bottom);
    expect(cursor.bottom).toBeLessThanOrEqual((await box(hud(page))).top);
  }).toPass({ timeout: 3000 });
}

/* Escape closes a dialog once it has taken focus; sooner, the key would still go to the note. */
async function dismiss(page: Page, dialog: Locator) {
  await expect(dialog).toBeVisible();
  await expect(dialog.locator(":focus")).toHaveCount(1);
  await page.keyboard.press("Escape");
  await expect(dialog).toBeHidden();
}

/* Runs an Ex command from Normal mode. */
async function ex(page: Page, command: string) {
  await editor(page).press("Escape");
  await editor(page).pressSequentially(`:${command}`, { delay: 20 });
  await page.keyboard.press("Enter");
}

const LONG_NOTE = Array.from({ length: 300 }, (_, i) =>
  (i + 1) % 13 === 0
    ? `Line ${i + 1}: a longer paragraph that runs past the column so that it wraps onto a second row of the note, and then a third when the column is narrow.`
    : `Line ${i + 1}: the quick brown fox jumps over the lazy dog.`,
).join("\n");

test.beforeEach(async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem("monotes-welcome-dismissed", "true"));
});

test("the chrome goes quiet while typing and returns by itself after a pause", async ({ page, isMobile }) => {
  test.skip(isMobile, "A phone's chrome is one bar; phone-bar.spec.ts checks it going quiet");
  await createNote(page);
  await page.keyboard.type("Typing clears the chrome.", { delay: 20 });
  await expect(navbar(page)).not.toHaveCSS("opacity", "1");
  await expect(hud(page)).toHaveAttribute("data-muted", "true");
  await expect(icons(page)).toHaveCSS("opacity", "0");
  // Muted is not gone: the status line stays readable.
  await expect(hud(page)).toBeVisible();
  expect(Number(await hud(page).locator("> div").evaluate((element) => getComputedStyle(element).opacity))).toBeGreaterThan(0.3);
  // Still quiet a second later: the pause is two seconds from the last keystroke.
  await page.waitForTimeout(1000);
  await expect(navbar(page)).not.toHaveCSS("opacity", "1");
  await expect(hud(page)).toHaveAttribute("data-muted", "true");
  await expect(navbar(page)).toHaveCSS("opacity", "1", { timeout: 3000 });
  await expect(hud(page)).not.toHaveAttribute("data-muted", "true");
  await expect(icons(page)).toHaveCSS("opacity", "1");
});

test("a screen reader gets the note's sync state and Vim mode by name, and the status line has no controls", async ({ page, isMobile }) => {
  await createNote(page);
  await expect(page.getByRole("status", { name: "Sync status", exact: true })).toHaveText("Local only");
  await expect(hud(page).getByRole("button")).toHaveCount(0);
  if (isMobile) await expect(vimMode(page)).toHaveCount(0);
  else await expect(vimMode(page)).toHaveText("Insert");
});

test("reduced motion changes the chrome without a transition", async ({ page, isMobile }) => {
  test.skip(isMobile, "A phone's chrome is one bar; phone-bar.spec.ts checks it under reduced motion");
  await page.emulateMedia({ reducedMotion: "reduce" });
  await createNote(page);
  for (const part of [hud(page), hud(page).locator("> div"), icons(page)]) {
    const durations = await part.evaluate((element) => getComputedStyle(element).transitionDuration);
    expect(durations.split(",").every((duration) => parseFloat(duration) === 0)).toBe(true);
  }
  await editor(page).fill("Typed");
  await expect(hud(page)).toHaveAttribute("data-muted", "true");
  await expect(icons(page)).toHaveCSS("opacity", "0");
});

test("on a phone the bar fits, Vim is off and the actions are a tap away", async ({ page, isMobile }) => {
  test.skip(!isMobile, "phone only");
  await createNote(page);
  await editor(page).fill("A note on a phone, long enough to count.");
  const bar = page.locator('[data-slot="thumb-bar"]');
  await expect(hud(page)).toBeHidden();
  await expect(vimMode(page)).toHaveCount(0);
  await expect(bar.getByRole("status", { name: "Sync status", exact: true })).toHaveText("Local only");
  // Nothing pushes the page sideways.
  const width = (await windowSize(page)).width;
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
  const at = await box(bar);
  expect(at.left).toBeGreaterThanOrEqual(0);
  expect(at.right).toBeLessThanOrEqual(width);

  // Typing mutes the bar, but its buttons stay where a thumb finds them.
  await expect(bar).toHaveAttribute("data-muted", "true");
  for (const button of await bar.getByRole("button").all()) {
    const size = await box(button);
    expect(size.right - size.left).toBeGreaterThanOrEqual(44);
    expect(size.bottom - size.top).toBeGreaterThanOrEqual(44);
  }
  await bar.getByRole("button", { name: "Preview Markdown" }).tap();
  await expect(bar).not.toHaveAttribute("data-muted", "true");
  await expect(preview(page)).toBeVisible();
  await bar.getByRole("button", { name: "Back to editing" }).tap();
  await expect(editor(page)).toBeVisible();
});

test.describe("with a keyboard and a pointer", () => {
  test.skip(({ isMobile }) => isMobile, "Vim is off on touch devices, and the phone layout has its own test");

  test("the editor types, moves, selects, searches and runs commands as it does without the chrome", async ({ page }) => {
    await createNote(page);

    // An empty note opens in Insert mode, and every character typed lands in it, across a pause that brings the
    // chrome back and a pointer move that does the same.
    const first = "alpha beta gamma delta 0123456789 !#$%&*+,-./:;<=>?@^_|~";
    await page.keyboard.type(first.slice(0, 22), { delay: 15 });
    await expect(hud(page)).toHaveAttribute("data-muted", "true");
    const lineTop = (await box(editor(page).locator(".cm-line").first())).top;
    await expect(hud(page)).not.toHaveAttribute("data-muted", "true", { timeout: 3500 });
    await expect(editor(page)).toBeFocused();
    expect((await box(editor(page).locator(".cm-line").first())).top).toBe(lineTop);
    await page.keyboard.type(first.slice(22, 33), { delay: 15 });
    await page.mouse.move(700, 500);
    await page.mouse.move(720, 520);
    await expect(hud(page)).not.toHaveAttribute("data-muted", "true");
    await expect(icons(page)).toHaveCSS("opacity", "1");
    await expect(editor(page)).toBeFocused();
    await page.keyboard.type(first.slice(33), { delay: 15 });
    await expect(editor(page)).toHaveText(first);
    await expect(vimMode(page)).toHaveText("Insert");

    // Escape brings the chrome back at once. Then motions, an operator, Visual mode and undo.
    await page.keyboard.press("Escape");
    await expect(hud(page)).not.toHaveAttribute("data-muted", "true");
    await expect(icons(page)).toHaveCSS("opacity", "1");
    await expect(vimMode(page)).toHaveText("Normal");
    await page.keyboard.type("gg0dw");
    await expect(editor(page)).toHaveText(first.slice(6));
    await page.keyboard.type("v");
    await expect(vimMode(page)).toHaveText("Visual");
    await page.keyboard.type("ed");
    await expect(editor(page)).toHaveText(first.slice(10));
    await page.keyboard.type("uu");
    await expect(editor(page)).toHaveText(first);

    // "/" searches from the command line at the bottom of the window, and Enter hands the keys back to the note.
    await page.keyboard.type("/gamma");
    await expect(page.locator(".cm-vim-panel")).toBeVisible();
    const panel = await box(page.locator(".cm-vim-panel"));
    expect(Math.abs(panel.bottom - (await windowSize(page)).height)).toBeLessThan(2);
    // As wide as the note, and on top: the status line doesn't cover what is being typed.
    const note = await box(column(page));
    expect(Math.abs(panel.left - note.left)).toBeLessThan(2);
    expect(Math.abs(panel.right - note.right)).toBeLessThan(2);
    expect(
      await page.locator(".cm-vim-panel").evaluate((element) => {
        const rect = element.getBoundingClientRect();
        return element.contains(document.elementFromPoint(rect.left + 24, rect.top + rect.height / 2));
      }),
    ).toBe(true);
    await page.keyboard.press("Enter");
    await expect(editor(page)).toBeFocused();
    await page.keyboard.type("x");
    await expect(editor(page)).toHaveText(first.replace("gamma", "amma"));
    // ":" runs Vim's own commands.
    await page.keyboard.type(":s/amma/gamma/");
    await page.keyboard.press("Enter");
    await expect(editor(page)).toHaveText(first);
    await expect(editor(page)).toBeFocused();

    // Dragging selects text, though the first move of the pointer is also what brings the chrome back.
    await page.keyboard.type("A more", { delay: 15 });
    await expect(hud(page)).toHaveAttribute("data-muted", "true");
    await page.keyboard.press("Escape");
    const line = await box(editor(page).locator(".cm-line").first());
    const y = (line.top + line.bottom) / 2;
    await page.mouse.move(line.left + 12, y);
    await page.mouse.down();
    await page.mouse.move(line.left + 140, y, { steps: 8 });
    await page.mouse.up();
    await expect(vimMode(page)).toHaveText("Visual");
    expect((await page.evaluate(() => window.getSelection()?.toString() ?? "")).length).toBeGreaterThan(5);
    await expect(editor(page)).toBeFocused();
    // A click puts the cursor where it lands and leaves Visual mode.
    await page.mouse.click(line.left + 60, y);
    await expect(vimMode(page)).toHaveText("Normal");
    await expect(editor(page)).toBeFocused();
    await expect(editor(page)).toHaveText(`${first} more`);
  });

  test("the status line keeps to the note's column as the sidebar, the window and the column width change", async ({ page }) => {
    await createNote(page);
    await editor(page).fill("A note to measure the chrome against.");
    await expectHudOnColumn(page);

    // Sidebar closed, then open again.
    await page.keyboard.press("Control+b");
    await expect(page.locator('[data-slot="sidebar"]').first()).toHaveAttribute("data-state", "collapsed");
    await expectHudOnColumn(page);
    await page.keyboard.press("Control+b");
    await expectHudOnColumn(page);

    // A narrower window, where the column fills the space beside the sidebar, and a wider one.
    await page.setViewportSize({ width: 1000, height: 700 });
    await expectHudOnColumn(page);
    await page.setViewportSize({ width: 1700, height: 1000 });
    await expectHudOnColumn(page);

    // Every column width the setting offers.
    for (const measure of ["60", "80", "120", "full", "100"]) {
      await page.evaluate((value) => {
        localStorage.setItem("monotes-editor-settings", JSON.stringify({ measure: value }));
        window.dispatchEvent(new StorageEvent("storage"));
      }, measure);
      await expectHudOnColumn(page);
    }
  });

  test("a 300-line note scrolls under the status line, and the cursor and the last line stay clear of it", async ({ page }) => {
    await createNote(page);
    await editor(page).fill(LONG_NOTE);
    await page.keyboard.press("Escape");

    await page.keyboard.type("gg");
    await expect.poll(() => scrollY(page)).toBe(0);
    await expectCursorVisible(page);
    await expectHudOnColumn(page);

    // Ctrl-d moves half a window at a time, not half the note, and deletes nothing (on macOS CodeMirror's own
    // Ctrl-d deletes the character under the cursor, unless Vim gets the key first).
    const height = (await windowSize(page)).height;
    for (let i = 0; i < 4; i++) {
      const before = await scrollY(page);
      await page.keyboard.press("Control+d");
      await expectCursorVisible(page);
      expect((await scrollY(page)) - before).toBeLessThan(height);
    }
    await expect.poll(() => scrollY(page)).toBeGreaterThan(200);
    await page.keyboard.press("Control+u");
    await expectCursorVisible(page);
    await page.keyboard.press("Control+f");
    await expectCursorVisible(page);
    await page.keyboard.press("Control+b");
    await expectCursorVisible(page);

    // Ctrl-e and Ctrl-y scroll the page a line each way, and the cursor stays on screen.
    const lineHeight = await editor(page).locator(".cm-line").first().evaluate((line) => line.getBoundingClientRect().height);
    const start = await settledScrollY(page);
    await page.keyboard.press("Control+e");
    await page.keyboard.press("Control+e");
    // The browser scrolls by whole pixels, so each press may be a fraction short.
    await expect.poll(async () => Math.abs((await scrollY(page)) - start - 2 * lineHeight)).toBeLessThan(2);
    await expectCursorVisible(page);
    await page.keyboard.press("Control+y");
    await page.keyboard.press("Control+y");
    await expect.poll(async () => Math.abs((await scrollY(page)) - start)).toBeLessThan(2);
    for (let i = 0; i < 40; i++) await page.keyboard.press("Control+e");
    await expectCursorVisible(page);
    await expectHudOnColumn(page);

    await page.keyboard.type("G");
    await expectCursorVisible(page);
    await expectHudOnColumn(page);

    // The wheel to the very end: the last line sits above the status line, which hasn't moved.
    await page.mouse.move(700, 400);
    await page.mouse.wheel(0, 200_000);
    await expect(async () => {
      const last = await box(editor(page).locator(".cm-line").last());
      expect(last.bottom).toBeLessThanOrEqual((await box(hud(page))).top);
      expect(last.bottom).toBeGreaterThan(0);
    }).toPass({ timeout: 3000 });
    await expectHudOnColumn(page);
    // Into the preview and back by shortcut: the note returns at the cursor, not at its top.
    await page.keyboard.type("G");
    await expectCursorVisible(page);
    await page.keyboard.press("Control+Alt+KeyP");
    await expect(preview(page)).toBeVisible();
    await page.keyboard.press("Control+Alt+KeyP");
    await expect(editor(page)).toBeFocused();
    await expectCursorVisible(page);
    await expectHudOnColumn(page);
    await page.mouse.move(700, 400);
    // And back to the top: the first line is under the actions, not behind them.
    await page.mouse.wheel(0, -200_000);
    await expect.poll(() => scrollY(page)).toBe(0);
    const firstLine = await box(editor(page).locator(".cm-line").first());
    expect(firstLine.top).toBeGreaterThanOrEqual((await box(toolbar(page))).bottom);
    // Every key above moved or scrolled; none of them edited the note.
    await expect(editor(page).locator(".cm-line").first()).toHaveText("Line 1: the quick brown fox jumps over the lazy dog.");
  });

  test("the action icons hide while typing, come back for the pointer and the keyboard, and each opens its action", async ({ page }) => {
    await createNote(page);
    await page.keyboard.type("# Heading", { delay: 15 });
    await expect(icons(page)).toHaveCSS("opacity", "0");

    // Hidden, they can still be reached: focus alone brings them back.
    await toolbar(page).getByRole("button", { name: "Preview Markdown" }).focus();
    await expect(icons(page)).toHaveCSS("opacity", "1");
    await editor(page).focus();

    // One click opens the preview and one returns to the note, with the caret where it was.
    await page.keyboard.type("!", { delay: 15 });
    await expect(icons(page)).toHaveCSS("opacity", "0");
    await toolbar(page).getByRole("button", { name: "Preview Markdown" }).click();
    await expect(icons(page)).toHaveCSS("opacity", "1");
    await expect(preview(page).getByRole("heading", { name: "Heading!" })).toBeVisible();
    await expect(page.getByRole("status", { name: "View", exact: true })).toHaveText("Preview");
    await toolbar(page).getByRole("button", { name: "Back to editing" }).click();
    await expect(preview(page)).toBeHidden();
    await expect(editor(page)).toBeFocused();

    // The tooltip names the action and its shortcut.
    await toolbar(page).getByRole("button", { name: "Open Agent access" }).hover();
    await expect(page.locator('[data-slot="tooltip-content"]')).toContainText("Open Agent access");

    // A dialog opened from an icon hands focus back to the note, not to the icon.
    await toolbar(page).getByRole("button", { name: "Open Agent access" }).click();
    await dismiss(page, agentAccess(page));
    await expect(editor(page)).toBeFocused();
    await toolbar(page).getByRole("button", { name: "Sign in to sync" }).click();
    await dismiss(page, signIn(page));
    await expect(editor(page)).toBeFocused();

    // The keyboard reaches them from the note: Escape, then Shift+Tab, lands on the last icon.
    await page.keyboard.type("?", { delay: 15 });
    await page.keyboard.press("Escape");
    await page.keyboard.press("Shift+Tab");
    await expect(toolbar(page).getByRole("button", { name: "Sign in to sync" })).toBeFocused();
    await expect(icons(page)).toHaveCSS("opacity", "1");
    await page.keyboard.press("Enter");
    await dismiss(page, signIn(page));
    await expect(editor(page)).toHaveText("# Heading!?");
  });

  test("each shortcut opens its action from Insert mode and types nothing", async ({ page }) => {
    await createNote(page);
    await page.keyboard.type("# Heading", { delay: 15 });
    await page.keyboard.press("Control+Alt+KeyP");
    await expect(preview(page)).toBeVisible();
    await page.keyboard.press("Control+Alt+KeyP");
    await expect(preview(page)).toBeHidden();
    await expect(editor(page)).toBeFocused();
    await page.keyboard.press("Control+Alt+KeyA");
    await dismiss(page, agentAccess(page));
    await expect(editor(page)).toBeFocused();
    await page.keyboard.press("Control+Alt+KeyS");
    await dismiss(page, signIn(page));
    await expect(editor(page)).toBeFocused();
    await page.keyboard.press("Control+Alt+KeyY");
    await expect(toastTitle(page, NO_CHANGES)).toBeVisible();
    await expect(editor(page)).toHaveText("# Heading");
    await expect(vimMode(page)).toHaveText("Insert");
  });

  test("the palette lists the note's actions after the notes and runs the one chosen", async ({ page }) => {
    await createNote(page);
    await page.keyboard.type("# Heading", { delay: 15 });
    await page.keyboard.press("Control+k");
    const palette = page.getByRole("dialog", { name: "Search notes", exact: true });
    const options = palette.getByRole("option");
    // The note comes first, so Enter on a new search opens a note as it always has.
    await expect(options.first()).toContainText("Heading");
    await expect(options.first()).toHaveAttribute("aria-selected", "true");
    await expect(options.nth(1)).toHaveText(/Preview Markdown/);
    for (const name of ["Preview Markdown", "Open Agent access", "Sign in to sync"]) {
      await expect(palette.getByRole("option", { name })).toBeVisible();
    }
    await palette.getByRole("combobox").fill("agent");
    await expect(palette.getByRole("option", { name: "Open Agent access" })).toBeVisible();
    await expect(palette.getByRole("option", { name: "Preview Markdown" })).toHaveCount(0);
    // No note matches, so the action is the first row.
    await expect(palette.getByRole("option", { name: "Open Agent access" })).toHaveAttribute("aria-selected", "true");
    await page.keyboard.press("Enter");
    await expect(palette).toBeHidden();
    await dismiss(page, agentAccess(page));
    await expect(editor(page)).toBeFocused();
    await page.keyboard.press("Control+k");
    await palette.getByRole("combobox").fill("sign in");
    await expect(palette.getByRole("option", { name: "Sign in to sync" })).toHaveAttribute("aria-selected", "true");
    await page.keyboard.press("Enter");
    await dismiss(page, signIn(page));
    await page.keyboard.press("Control+k");
    await palette.getByRole("combobox").fill("preview");
    await expect(palette.getByRole("option", { name: "Preview Markdown" })).toHaveAttribute("aria-selected", "true");
    await page.keyboard.press("Enter");
    await expect(preview(page)).toBeVisible();

    // Off a note there is nothing to act on.
    await page.goto("/trash");
    await page.keyboard.press("Control+k");
    await expect(palette).toBeVisible();
    await expect(palette.getByRole("option", { name: "Preview Markdown" })).toHaveCount(0);
    await expect(palette.getByRole("option", { name: "Open Agent access" })).toHaveCount(0);
  });

  test.describe("Ex commands", () => {
    test(":agents opens Agent access", async ({ page }) => {
      await createNote(page);
      await ex(page, "agents");
      await expect(agentAccess(page)).toBeVisible();
    });

    test(":sync opens the sync action of a Local only note", async ({ page }) => {
      await createNote(page);
      await ex(page, "sync");
      await expect(signIn(page)).toBeVisible();
    });

    test(":changes says where changes are kept, on a note that isn't connected", async ({ page }) => {
      await createNote(page);
      await ex(page, "changes");
      await expect(toastTitle(page, NO_CHANGES)).toBeVisible();
    });

    for (const command of ["prev", "preview"]) {
      test(`:${command} opens the preview`, async ({ page }) => {
        await createNote(page);
        await editor(page).fill("# Heading");
        await ex(page, command);
        await expect(preview(page).getByRole("heading", { name: "Heading" })).toBeVisible();
        await expect(page.getByRole("status", { name: "View", exact: true })).toHaveText("Preview");
      });
    }

    test("Insert mode types a command's letters as text", async ({ page }) => {
      await createNote(page);
      // An empty note opens in Insert mode.
      await page.keyboard.type(":sync :agents :changes", { delay: 20 });
      await page.keyboard.press("Enter");
      await expect(editor(page)).toHaveText(":sync :agents :changes");
      await expect(page.getByRole("dialog")).toHaveCount(0);
    });
  });
});
