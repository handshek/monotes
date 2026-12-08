/*
 * PROTOTYPE checks. The note chrome prototype has two independent choices, a status HUD (column, pill, bar) and how
 * the actions are reached (icons, hover, keys). Every combination must stay where it belongs and stay out of the
 * editor's way; these run the same script over all nine.
 */
import { expect, test, type Locator, type Page } from "@playwright/test";
import { createNote, editor, toastTitle } from "./notes-helpers";

const HUDS = ["column", "pill", "bar"] as const;
const ACTIONS = ["icons", "hover", "keys"] as const;
type Hud = (typeof HUDS)[number];
type Actions = (typeof ACTIONS)[number];

const hud = (page: Page) => page.locator('[data-slot="note-hud"]');
const column = (page: Page) => page.locator("main > section");
const toolbar = (page: Page) => page.getByRole("toolbar", { name: "Note actions" });
const icons = (page: Page) => toolbar(page).locator("> div");
const preview = (page: Page) => page.getByRole("article", { name: "Note preview" });

async function open(page: Page, choice: { hud: Hud; actions: Actions }, settings?: Record<string, unknown>) {
  await page.addInitScript(
    ([chosen, editorSettings]) => {
      localStorage.setItem("monotes-welcome-dismissed", "true");
      localStorage.setItem("monotes-prototype-hud", chosen.hud);
      localStorage.setItem("monotes-prototype-actions", chosen.actions);
      if (editorSettings && !localStorage.getItem("monotes-editor-settings")) {
        localStorage.setItem("monotes-editor-settings", JSON.stringify(editorSettings));
      }
    },
    [choice, settings ?? null] as const,
  );
  const id = await createNote(page);
  await expect(hud(page)).toBeVisible();
  return id;
}

const box = (locator: Locator) =>
  locator.evaluate((element) => {
    const rect = element.getBoundingClientRect();
    return { left: rect.left, right: rect.right, top: rect.top, bottom: rect.bottom };
  });

const windowSize = (page: Page) => page.evaluate(() => ({ width: document.documentElement.clientWidth, height: window.innerHeight }));

/* The HUD is where its variant says, whatever the sidebar, the window, the column width or the scroll position. */
async function expectHudPlaced(page: Page, kind: Hud) {
  await expect(async () => {
    const [at, win] = [await box(hud(page)), await windowSize(page)];
    if (kind === "column") {
      const note = await box(column(page));
      expect(Math.abs(at.left - note.left)).toBeLessThan(1);
      expect(Math.abs(at.right - note.right)).toBeLessThan(1);
      expect(Math.abs(at.bottom - win.height)).toBeLessThan(1);
    } else if (kind === "bar") {
      const area = await box(page.locator('[data-slot="sidebar-inset"]'));
      expect(Math.abs(at.left - area.left)).toBeLessThan(1);
      expect(Math.abs(at.right - win.width)).toBeLessThan(1);
      expect(Math.abs(at.bottom - win.height)).toBeLessThan(1);
    } else {
      expect(at.left).toBeGreaterThanOrEqual(0);
      expect(win.width - at.right).toBeGreaterThanOrEqual(8);
      expect(win.width - at.right).toBeLessThanOrEqual(16);
      expect(win.height - at.bottom).toBeGreaterThanOrEqual(8);
      expect(win.height - at.bottom).toBeLessThanOrEqual(16);
    }
  }).toPass({ timeout: 3000 });
}

/* The Vim cursor's row is on screen: under the top chrome and above the HUD. */
async function expectCursorVisible(page: Page) {
  await expect(async () => {
    const cursor = await box(page.locator(".cm-fat-cursor").first());
    const top = (await toolbar(page).count()) ? (await box(toolbar(page))).bottom : 48;
    expect(cursor.top).toBeGreaterThanOrEqual(top);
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

const LONG_NOTE = Array.from({ length: 300 }, (_, i) =>
  (i + 1) % 13 === 0
    ? `Line ${i + 1}: a longer paragraph that runs past the column so that it wraps onto a second row of the note, and then a third when the column is narrow.`
    : `Line ${i + 1}: the quick brown fox jumps over the lazy dog.`,
).join("\n");

for (const kind of HUDS) {
  for (const actions of ACTIONS) {
    const combo = `hud=${kind} actions=${actions}`;

    test.describe(combo, () => {
      test("the editor types, moves, selects, searches and runs commands as it does without the chrome", async ({ page, isMobile }) => {
        test.skip(isMobile, "Vim is off on touch devices");
        await open(page, { hud: kind, actions });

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
        await expect(editor(page)).toBeFocused();
        await page.keyboard.type(first.slice(33), { delay: 15 });
        await expect(editor(page)).toHaveText(first);
        await expect(page.getByRole("status", { name: "Vim mode", exact: true })).toHaveText("Insert");

        // Motions, an operator, Visual mode and undo.
        await page.keyboard.press("Escape");
        await expect(page.getByRole("status", { name: "Vim mode", exact: true })).toHaveText("Normal");
        await page.keyboard.type("gg0dw");
        await expect(editor(page)).toHaveText(first.slice(6));
        await page.keyboard.type("v");
        await expect(page.getByRole("status", { name: "Vim mode", exact: true })).toHaveText("Visual");
        await page.keyboard.type("ed");
        await expect(editor(page)).toHaveText(first.slice(10));
        await page.keyboard.type("uu");
        await expect(editor(page)).toHaveText(first);

        // "/" searches from the command line at the bottom of the window, and Enter hands the keys back to the note.
        await page.keyboard.type("/gamma");
        await expect(page.locator(".cm-vim-panel")).toBeVisible();
        const panel = await box(page.locator(".cm-vim-panel"));
        expect(Math.abs(panel.bottom - (await windowSize(page)).height)).toBeLessThan(2);
        // As wide as the note, and on top: no HUD covers what is being typed.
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
        await expect(page.getByRole("status", { name: "Vim mode", exact: true })).toHaveText("Visual");
        expect((await page.evaluate(() => window.getSelection()?.toString() ?? "")).length).toBeGreaterThan(5);
        await expect(editor(page)).toBeFocused();
        // A click puts the cursor where it lands and leaves Visual mode.
        await page.mouse.click(line.left + 60, y);
        await expect(page.getByRole("status", { name: "Vim mode", exact: true })).toHaveText("Normal");
        await expect(editor(page)).toBeFocused();
        await expect(editor(page)).toHaveText(`${first} more`);
      });

      test("the HUD keeps its place as the sidebar, the window and the column width change", async ({ page, isMobile }) => {
        test.skip(isMobile, "the phone layout has its own test");
        await open(page, { hud: kind, actions });
        await editor(page).fill("A note to measure the chrome against.");
        await expectHudPlaced(page, kind);

        // Sidebar closed, then open again.
        await page.keyboard.press("Control+b");
        await expect(page.locator('[data-slot="sidebar"]').first()).toHaveAttribute("data-state", "collapsed");
        await expectHudPlaced(page, kind);
        await page.keyboard.press("Control+b");
        await expectHudPlaced(page, kind);

        // A narrower window, where the column fills the space beside the sidebar, and a wider one.
        await page.setViewportSize({ width: 1000, height: 700 });
        await expectHudPlaced(page, kind);
        await page.setViewportSize({ width: 1700, height: 1000 });
        await expectHudPlaced(page, kind);

        // Every column width the setting offers.
        for (const measure of ["60", "80", "120", "full", "100"]) {
          await page.evaluate((value) => {
            localStorage.setItem("monotes-editor-settings", JSON.stringify({ measure: value }));
            window.dispatchEvent(new StorageEvent("storage"));
          }, measure);
          await expectHudPlaced(page, kind);
        }
      });

      test("a 300-line note scrolls under the HUD, and the cursor and the last line stay clear of it", async ({ page, isMobile }) => {
        test.skip(isMobile, "Vim is off on touch devices");
        await open(page, { hud: kind, actions });
        await editor(page).fill(LONG_NOTE);
        await page.keyboard.press("Escape");

        await page.keyboard.type("gg");
        await expect.poll(() => page.evaluate(() => window.scrollY)).toBe(0);
        await expectCursorVisible(page);
        await expectHudPlaced(page, kind);

        for (let i = 0; i < 4; i++) {
          await page.keyboard.press("Control+d");
          await expectCursorVisible(page);
        }
        await expect.poll(() => page.evaluate(() => window.scrollY)).toBeGreaterThan(200);
        await expectHudPlaced(page, kind);

        await page.keyboard.type("G");
        await expectCursorVisible(page);
        await expectHudPlaced(page, kind);

        // The wheel to the very end: the last line sits above the HUD, which hasn't moved.
        await page.mouse.move(700, 400);
        await page.mouse.wheel(0, 200_000);
        await expect(async () => {
          const last = await box(editor(page).locator(".cm-line").last());
          expect(last.bottom).toBeLessThanOrEqual((await box(hud(page))).top);
          expect(last.bottom).toBeGreaterThan(0);
        }).toPass({ timeout: 3000 });
        await expectHudPlaced(page, kind);
        // Into the preview and back by shortcut: the note returns at the cursor, not at its top.
        await page.keyboard.type("G");
        await expectCursorVisible(page);
        await page.keyboard.press("Control+Alt+KeyP");
        await expect(preview(page)).toBeVisible();
        await page.keyboard.press("Control+Alt+KeyP");
        await expect(editor(page)).toBeFocused();
        await expectCursorVisible(page);
        await expectHudPlaced(page, kind);
        await page.mouse.move(700, 400);
        // And back to the top: the first line is under the top chrome, not behind it.
        await page.mouse.wheel(0, -200_000);
        await expect.poll(() => page.evaluate(() => window.scrollY)).toBe(0);
        const firstLine = await box(editor(page).locator(".cm-line").first());
        expect(firstLine.top).toBeGreaterThanOrEqual((await toolbar(page).count()) ? (await box(toolbar(page))).bottom : 48);
        await expectHudPlaced(page, kind);
      });

      test("every action has a button or none, a shortcut, an Ex command and a palette row", async ({ page, isMobile }) => {
        test.skip(isMobile, "the phone layout has its own test");
        await open(page, { hud: kind, actions });
        const agentAccess = page.getByRole("dialog", { name: "Agent access", exact: true });
        const signIn = page.getByRole("dialog", { name: "Sign in to sync", exact: true });
        await page.keyboard.type("# Heading", { delay: 15 });

        // The HUD is status only, and says the same to a screen reader.
        await expect(hud(page).getByRole("button")).toHaveCount(0);
        await expect(page.getByRole("status", { name: "Sync status", exact: true })).toHaveText("Local only");
        await expect(hud(page)).toHaveAttribute("data-muted", "true");
        await expect(hud(page)).toBeVisible();
        expect(Number(await hud(page).locator("> div").evaluate((element) => getComputedStyle(element).opacity))).toBeGreaterThan(0.3);

        if (actions === "keys") {
          await expect(toolbar(page)).toHaveCount(0);
        } else {
          // While someone types the icons fade (icons) or hide (hover); either way a click still lands.
          await expect(icons(page)).toHaveCSS("opacity", actions === "icons" ? "0.3" : "0");
          await toolbar(page).getByRole("button", { name: "Preview Markdown" }).evaluate((button: HTMLElement) => button.click());
          await expect(preview(page).getByRole("heading", { name: "Heading" })).toBeVisible();
          await expect(page.getByRole("status", { name: "View", exact: true })).toHaveText("Preview");
          // The pointer brings them back; one click returns to the note, with the caret where it was.
          await toolbar(page).getByRole("button", { name: "Back to editing" }).click();
          await expect(icons(page)).toHaveCSS("opacity", "1");
          await expect(preview(page)).toBeHidden();
          await expect(editor(page)).toBeFocused();
          // A dialog opened from an icon hands focus back to the note, not to the icon.
          await toolbar(page).getByRole("button", { name: "Open Agent access" }).click();
          await dismiss(page, agentAccess);
          await expect(editor(page)).toBeFocused();
          await toolbar(page).getByRole("button", { name: "Sign in to sync" }).click();
          await dismiss(page, signIn);
          await expect(editor(page)).toBeFocused();
          // The keyboard reaches them: Escape then Shift+Tab leaves the note backwards, onto the last icon.
          await page.keyboard.type("A!", { delay: 15 });
          await page.keyboard.press("Escape");
          await page.keyboard.press("Shift+Tab");
          await expect(toolbar(page).getByRole("button", { name: "Sign in to sync" })).toBeFocused();
          await expect(icons(page)).toHaveCSS("opacity", "1");
          await page.keyboard.press("Enter");
          await dismiss(page, signIn);
          await editor(page).focus();
          await page.keyboard.type("x");
        }
        const text = (await editor(page).textContent()) ?? "";

        // Shortcuts, from Insert mode: none of them types a character.
        await page.keyboard.press("Escape");
        await page.keyboard.type("A");
        await page.keyboard.press("Control+Alt+KeyP");
        await expect(preview(page)).toBeVisible();
        await page.keyboard.press("Control+Alt+KeyP");
        await expect(preview(page)).toBeHidden();
        await expect(editor(page)).toBeFocused();
        await page.keyboard.press("Control+Alt+KeyA");
        await dismiss(page, agentAccess);
        await expect(editor(page)).toBeFocused();
        await page.keyboard.press("Control+Alt+KeyS");
        await dismiss(page, signIn);
        await expect(editor(page)).toBeFocused();
        await page.keyboard.press("Control+Alt+KeyY");
        await expect(toastTitle(page, "Changes are kept for connected notes. Connect this note from Agent access.")).toBeVisible();
        await expect(editor(page)).toHaveText(text);

        // Ex commands, from Normal mode.
        await page.keyboard.press("Escape");
        await page.keyboard.type(":agents");
        await page.keyboard.press("Enter");
        await dismiss(page, agentAccess);
        await editor(page).focus();
        await page.keyboard.type(":preview");
        await page.keyboard.press("Enter");
        await expect(preview(page)).toBeVisible();
        await page.keyboard.press("Escape");
        await expect(editor(page)).toBeFocused();

        // The palette lists the note's actions with their shortcuts, and runs the one chosen.
        await page.keyboard.press("Control+k");
        const palette = page.getByRole("dialog", { name: "Search notes", exact: true });
        for (const name of ["Preview Markdown", "Open Agent access", "Sign in to sync"]) {
          await expect(palette.getByRole("option", { name })).toBeVisible();
        }
        await palette.getByRole("combobox").fill("agent");
        await expect(palette.getByRole("option", { name: "Open Agent access" })).toBeVisible();
        await expect(palette.getByRole("option", { name: "Preview Markdown" })).toHaveCount(0);
        await page.keyboard.press("Enter");
        await expect(palette).toBeHidden();
        await dismiss(page, agentAccess);
        await expect(editor(page)).toBeFocused();
        await page.keyboard.press("Control+k");
        await palette.getByRole("combobox").fill("preview");
        await page.keyboard.press("Enter");
        await expect(preview(page)).toBeVisible();
        await expect(editor(page)).toHaveText(text);
      });

      test("on a phone the HUD fits, Vim is off and the actions are a tap away", async ({ page, isMobile }) => {
        test.skip(!isMobile, "phone only");
        await open(page, { hud: kind, actions });
        await editor(page).fill("A note on a phone, long enough to count.");
        await expectHudPlaced(page, kind);
        await expect(page.getByRole("status", { name: "Vim mode", exact: true })).toHaveCount(0);
        await expect(hud(page).getByRole("status", { name: "Sync status", exact: true })).toHaveText("Local only");
        await expect(hud(page)).toContainText("9 words");
        // Nothing pushes the page sideways.
        expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual((await windowSize(page)).width);
        const at = await box(hud(page));
        expect(at.left).toBeGreaterThanOrEqual(0);
        expect(at.right).toBeLessThanOrEqual((await windowSize(page)).width);

        if (actions === "keys") {
          // No buttons and no keyboard shortcuts on a phone: the search in the sidebar lists the actions.
          await expect(toolbar(page)).toHaveCount(0);
          await page.getByRole("button", { name: "Toggle sidebar", exact: true }).click();
          await page.getByRole("dialog", { name: "Sidebar", exact: true }).getByRole("button", { name: "Search", exact: true }).click();
          await page.getByRole("dialog", { name: "Search notes", exact: true }).getByRole("option", { name: "Preview Markdown" }).click();
          await expect(preview(page)).toBeVisible();
          return;
        }
        // Typing fades or hides the icons; with no pointer to move, a touch or the pause brings them back.
        await expect(icons(page)).toHaveCSS("opacity", actions === "icons" ? "0.3" : "0");
        const button = toolbar(page).getByRole("button", { name: "Preview Markdown" });
        const size = await box(button);
        expect(size.right - size.left).toBeGreaterThanOrEqual(44);
        expect(size.bottom - size.top).toBeGreaterThanOrEqual(44);
        await button.tap();
        await expect(icons(page)).toHaveCSS("opacity", "1");
        await expect(preview(page)).toBeVisible();
        await toolbar(page).getByRole("button", { name: "Back to editing" }).tap();
        await expect(editor(page)).toBeVisible();
      });
    });
  }
}

for (const kind of HUDS) {
  test(`hud=${kind}: reduced motion changes state without a transition`, async ({ page }) => {
    await page.emulateMedia({ reducedMotion: "reduce" });
    await open(page, { hud: kind, actions: "icons" });
    for (const part of [hud(page), hud(page).locator("> div"), icons(page)]) {
      const durations = await part.evaluate((element) => getComputedStyle(element).transitionDuration);
      expect(durations.split(",").every((duration) => parseFloat(duration) === 0)).toBe(true);
    }
    await editor(page).fill("Typed");
    await expect(hud(page)).toHaveAttribute("data-muted", "true");
    await expect(icons(page)).toHaveCSS("opacity", "0.3");
  });
}
