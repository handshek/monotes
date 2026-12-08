import { expect, test, type Locator, type Page } from "@playwright/test";
import { createNote, editor, openSidebar, waitForStoredContent } from "./notes-helpers";

/*
 * A row that cuts its note's title off shows the whole title in a tooltip, on hover and on keyboard focus. A row whose
 * title fits shows none, a finger never gets one, and a long list stays as cheap as it was.
 */

const LONG = "Quarterly planning notes for the sync engine rewrite and the offline queue";
const LONGER = "Reading list about conflict free replicated data types and local first software";
const SHORT = "Groceries";

const tooltip = (page: Page) => page.locator('[data-slot="tooltip-content"]');
const rows = (page: Page) => page.getByRole("list", { name: "Notes" });
const row = (page: Page, title: string) => rows(page).getByRole("link", { name: new RegExp(`^${title}`) });

async function writeNote(page: Page, content: string) {
  const id = await createNote(page);
  await editor(page).fill(content);
  await waitForStoredContent(page, id, content);
  return id;
}

/* Rests the pointer on the note, away from every row. */
const leaveList = (page: Page) => page.mouse.move(900, 500);

/* Long enough for a tooltip to have opened after its 500ms delay, had one been coming. */
const WAIT_OUT_DELAY = 900;

async function expectNoTooltip(page: Page) {
  await page.waitForTimeout(WAIT_OUT_DELAY);
  await expect(tooltip(page)).toHaveCount(0);
}

/* The row's own text is what a screen reader reads; the tooltip gives the link no second name or description. */
async function expectReadOnce(link: Locator, name: string) {
  await expect(link).toHaveAccessibleName(name);
  await expect(link).toHaveAccessibleDescription("");
  await expect(link).not.toHaveAttribute("aria-label");
  await expect(link).not.toHaveAttribute("aria-describedby");
  await expect(link).not.toHaveAttribute("title");
}

test.describe("with a mouse and a keyboard", () => {
  test.skip(({ isMobile }) => isMobile, "A phone has no hover and no Tab key.");

  test("a long title shows whole in a tooltip on hover and on keyboard focus", async ({ page }) => {
    await writeNote(page, `# ${LONG}\nfirst line of the note`);
    const link = row(page, LONG);
    await expect(link).toBeVisible();
    await leaveList(page);

    // The row still takes its hover wash and, further down, its focus ring.
    const item = link.locator('xpath=ancestor::*[@role="listitem"]');
    const resting = await item.evaluate((el) => getComputedStyle(el).backgroundColor);
    await link.hover();
    await expect(tooltip(page)).toHaveText(LONG);
    await expect(tooltip(page)).toBeVisible();
    await expect(item).not.toHaveCSS("background-color", resting);
    // Beside the sidebar, so it covers no other row.
    const [tip, list] = await Promise.all([tooltip(page).boundingBox(), rows(page).boundingBox()]);
    expect(tip!.x).toBeGreaterThanOrEqual(list!.x + list!.width);
    // As written: a title is not a label, so it keeps its case.
    await expect(tooltip(page)).toHaveCSS("text-transform", "none");
    await expectReadOnce(link, `${LONG} first line of the note`);
    await expect(tooltip(page)).not.toHaveAttribute("role");

    await leaveList(page);
    await expect(tooltip(page)).toHaveCount(0);

    // Tab from the button above the list lands on the row, and the title shows without the hover delay.
    await page.getByRole("button", { name: "Trash", exact: true }).focus();
    await page.keyboard.press("Tab");
    await expect(link).toBeFocused();
    await expect(tooltip(page)).toHaveText(LONG);
    await expect(item).toHaveCSS("outline-style", "solid");
    await expectReadOnce(link, `${LONG} first line of the note`);
    // Escape puts it away and leaves focus on the row.
    await page.keyboard.press("Escape");
    await expect(tooltip(page)).toHaveCount(0);
    await expect(link).toBeFocused();
    // The row's own button has its name and no title tooltip.
    await page.keyboard.press("Tab");
    await expect(page.getByRole("button", { name: `Options for ${LONG}`, exact: true })).toBeFocused();
    await expectNoTooltip(page);
  });

  test("a title that fits shows no tooltip, even when the line after it is cut off", async ({ page }) => {
    await writeNote(page, SHORT);
    await writeNote(page, `Errands\n${"a preview long enough that the row has to cut it off somewhere ".repeat(2)}`);
    // A note is only saved once something is typed into it; text that is all spaces still lists as untitled.
    await writeNote(page, " ");
    await leaveList(page);
    const cutPreview = row(page, "Errands");
    // The row does truncate; only its title is whole.
    expect(await cutPreview.evaluate((link) => link.scrollWidth > link.clientWidth)).toBe(true);

    for (const link of [row(page, SHORT), cutPreview, row(page, "Untitled note")]) {
      await link.hover();
      await expectNoTooltip(page);
      await link.focus();
      await expectNoTooltip(page);
    }
  });

  test("a sweep down the list shows nothing, and an open tooltip moves between rows at once", async ({ page }) => {
    await writeNote(page, SHORT);
    await writeNote(page, LONG);
    await writeNote(page, LONGER);
    await leaveList(page);

    // The pointer crosses every row without resting on one.
    for (const title of [LONGER, LONG, SHORT]) {
      await row(page, title).hover();
      await page.waitForTimeout(100);
      await expect(tooltip(page)).toHaveCount(0);
    }
    await leaveList(page);
    await expectNoTooltip(page);

    await row(page, LONG).hover();
    await expect(tooltip(page)).toHaveText(LONG);
    // Once one is open the next row's replaces it well inside the 500ms a first tooltip waits.
    await row(page, LONGER).hover();
    await expect(tooltip(page)).toHaveText(LONGER, { timeout: 250 });
    // A row with nothing more to show clears it.
    await row(page, SHORT).hover();
    await expect(tooltip(page)).toHaveCount(0);
  });

  test("search results show a cut-off title on hover and for the row the arrow keys choose", async ({ page }) => {
    // Narrow enough that the results cut both long titles off.
    await page.setViewportSize({ width: 620, height: 800 });
    await writeNote(page, SHORT);
    await writeNote(page, `${LONG}\nbody`);
    await writeNote(page, `${LONGER}\nbody`);
    await page.keyboard.press("ControlOrMeta+k");
    const dialog = page.getByRole("dialog", { name: "Search notes", exact: true });
    const search = dialog.getByRole("combobox", { name: "Search notes", exact: true });
    await expect(search).toBeFocused();
    const result = (title: string) => dialog.getByRole("option", { name: new RegExp(`^${title}`) });
    await expect(result(LONGER)).toHaveAttribute("aria-selected", "true");
    await expectNoTooltip(page);

    await result(LONG).hover();
    await expect(tooltip(page)).toHaveText(LONG);
    await page.mouse.move(5, 5);
    await expect(tooltip(page)).toHaveCount(0);
    await result(SHORT).hover();
    await expectNoTooltip(page);

    // Focus stays in the field; the chosen row stands in for the focused one.
    await page.mouse.move(5, 5);
    await search.press("ArrowUp");
    await expect(result(LONG)).toHaveAttribute("aria-selected", "true");
    await expect(tooltip(page)).toHaveText(LONG);
    await search.press("ArrowUp");
    await expect(tooltip(page)).toHaveText(LONGER);
    await search.press("ArrowDown");
    await search.press("ArrowDown");
    await expect(result(SHORT)).toHaveAttribute("aria-selected", "true");
    await expect(tooltip(page)).toHaveCount(0);
    await search.press("ArrowUp");
    await expect(tooltip(page)).toHaveText(LONG);
    // Typing changes the rows, so the title goes.
    await search.pressSequentially("read");
    await expect(dialog.getByRole("option")).toHaveCount(1);
    await expect(tooltip(page)).toHaveCount(0);
    await search.press("ArrowDown");
    await expect(tooltip(page)).toHaveText(LONGER);
    // One Escape still closes the search, tooltip and all.
    await search.press("Escape");
    await expect(dialog).toBeHidden();
    await expect(tooltip(page)).toHaveCount(0);
  });

  test("300 notes still render fast, and typing re-renders only the open note's row", async ({ page }) => {
    const id = await writeNote(page, "Open note");
    await page.evaluate(
      ({ count, title }) =>
        new Promise<void>((resolve, reject) => {
          const request = indexedDB.open("monotes-db");
          request.onerror = () => reject(request.error);
          request.onsuccess = () => {
            const db = request.result;
            const transaction = db.transaction("notes", "readwrite");
            const store = transaction.objectStore("notes");
            const now = Date.now();
            for (let i = 0; i < count; i++) {
              store.put({
                id: `seeded-${i}`,
                owner: "local",
                content: `${title} ${i}\nline ${i} of the note`,
                updatedAt: now - 60_000 - i * 1000,
                cloudStatus: "local",
              });
            }
            transaction.oncomplete = () => {
              db.close();
              resolve();
            };
            transaction.onerror = () => reject(transaction.error);
          };
        }),
      { count: 300, title: LONG },
    );

    // Long tasks from here on, read after each step.
    await page.addInitScript(() => {
      const longTasks: number[] = [];
      Object.assign(window, { monotesLongTasks: longTasks });
      new PerformanceObserver((list) => {
        for (const entry of list.getEntries()) longTasks.push(entry.duration);
      }).observe({ type: "longtask", buffered: true });
    });
    const takeLongTasks = () =>
      page.evaluate(() => (window as unknown as { monotesLongTasks: number[] }).monotesLongTasks.splice(0));

    const started = Date.now();
    await page.reload();
    await expect(rows(page).getByRole("link")).toHaveCount(301);
    await expect(editor(page)).toBeVisible();
    const listed = Date.now() - started;
    test.info().annotations.push({ type: "300 notes listed after reload", description: `${listed}ms` });
    // A whole page load with the list in it: near 150ms on a laptop against a production build, the same as before
    // the rows had tooltips. The budget is loose enough for a slow machine and tight enough to catch a list that got
    // several times dearer.
    expect(listed).toBeLessThan(1500);

    // Each row keeps the props it rendered with for as long as it does not render again.
    const rowProps = () =>
      rows(page)
        .getByRole("listitem")
        .evaluateAll((items) => {
          type Fiber = { memoizedProps: Record<string, unknown> | null; return: Fiber | null };
          const seen = ((window as unknown as { monotesRowProps?: Map<string, unknown> }).monotesRowProps ??= new Map());
          const changed: string[] = [];
          for (const item of items) {
            const key = Object.keys(item).find((name) => name.startsWith("__reactFiber$"));
            let fiber = key ? (item as unknown as Record<string, Fiber | null>)[key] : null;
            while (fiber && !(fiber.memoizedProps && "actions" in fiber.memoizedProps && "selected" in fiber.memoizedProps)) {
              fiber = fiber.return;
            }
            if (!fiber?.memoizedProps) throw new Error("No row component found for a list item.");
            const noteId = String(fiber.memoizedProps.id);
            if (seen.has(noteId) && seen.get(noteId) !== fiber.memoizedProps) changed.push(noteId);
            seen.set(noteId, fiber.memoizedProps);
          }
          return { rows: items.length, changed };
        });
    expect(await rowProps()).toEqual({ rows: 301, changed: [] });
    await editor(page).fill("Open note with more words");
    await expect(row(page, "Open note with more words")).toBeVisible();
    expect(await rowProps()).toEqual({ rows: 301, changed: [id] });

    // Showing a title among 300 rows does not stall the page.
    await takeLongTasks();
    const first = row(page, `${LONG} 0`);
    await first.hover();
    await expect(tooltip(page)).toHaveText(`${LONG} 0`);
    await row(page, `${LONG} 1\\b`).hover();
    await expect(tooltip(page)).toHaveText(`${LONG} 1`, { timeout: 250 });
    await leaveList(page);
    await expect(tooltip(page)).toHaveCount(0);
    const stalls = await takeLongTasks();
    test.info().annotations.push({ type: "long tasks while showing titles", description: JSON.stringify(stalls) });
    expect(stalls.filter((duration) => duration > 100)).toEqual([]);
    expect(await rowProps()).toEqual({ rows: 301, changed: [] });
  });
});

test("a touch screen never shows the tooltip", async ({ page, isMobile }) => {
  test.skip(!isMobile, "Runs on the phone.");
  const id = await writeNote(page, `${LONG}\nfirst line of the note`);
  await openSidebar(page, true);
  const link = page.getByRole("dialog", { name: "Sidebar", exact: true }).locator(`a[href="/${id}"]`);
  // The whole title is still there to read.
  await expect(link).toHaveAccessibleName(`${LONG} first line of the note`);
  expect(await link.evaluate((el) => el.scrollWidth > el.clientWidth)).toBe(true);
  await link.hover();
  await expectNoTooltip(page);
  await link.focus();
  await expectNoTooltip(page);
  await link.tap();
  await expectNoTooltip(page);
});
