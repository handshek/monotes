/*
 * The whole verification tour against a running server: Vim Insert and Normal typing, Ex commands, the status line,
 * the hover actions, the Cmd/Ctrl+K palette, Markdown preview, a 1440/390 x light/dark screenshot matrix, a short
 * video, and (on a --signed-in server) signing in and syncing a note to the private backend.
 *
 *   bun .agents/skills/verify-monotes/scripts/tour.ts [--url http://localhost:3600] [--only vim,palette,...]
 *
 * Sections: vim, chrome, palette, preview, matrix, video, signed-in. Writes screenshots, video.webm and report.md
 * into a new .audit/verify/<time>-tour folder, prints each check, and exits 1 if any check failed.
 */
import { expect, type Page } from "@playwright/test";
import { execFileSync } from "node:child_process";
import { writeFileSync } from "node:fs";
import { join, relative } from "node:path";
import {
  ROOT, editor, evidenceDir, ex, hoverActions, hud, insert, normal, open, openNew, openPalette, palette, preview,
  serverMode, serverUrl, shoot, shootMatrix, signIn, syncStatus, toast, viewStatus, vimMode,
} from "./monotes";

const url = serverUrl();
const mode = serverMode(url);
const onlyFlag = process.argv.indexOf("--only");
const only = onlyFlag >= 0 ? new Set(process.argv[onlyFlag + 1].split(",")) : null;
const wants = (section: string) => (only ? only.has(section) : section !== "signed-in" || mode === "signed-in");
const dir = evidenceDir("tour");
const results: { section: string; check: string; ok: boolean; detail?: string }[] = [];
const evidence: string[] = [];

async function check(section: string, name: string, run: () => Promise<unknown>) {
  try {
    const detail = await run();
    results.push({ section, check: name, ok: true, detail: typeof detail === "string" ? detail : undefined });
    console.log(`ok   [${section}] ${name}${typeof detail === "string" ? ` (${detail})` : ""}`);
  } catch (error) {
    const message = String(error instanceof Error ? error.message : error).split("\n")[0];
    results.push({ section, check: name, ok: false, detail: message });
    console.log(`FAIL [${section}] ${name}: ${message}`);
  }
}

// Enter on a task line continues the list with "- [ ] ", so the keys for the last line leave the marker out.
const NOTE_LINES = ["# Verify Monotes", "", "Typed in Insert mode.", "", "- [x] a checked task", "- [ ] an open task"];
const NOTE_KEYS = [...NOTE_LINES.slice(0, -1), "an open task"].join("\n");
const NOTE_TEXT = NOTE_LINES.join("");

/* A note typed through Vim the way a person would, left in Normal mode. */
async function typeNote(page: Page, width: 1440 | 390 = 1440) {
  await openNew(page);
  if (width === 390) await editor(page).fill(NOTE_LINES.join("\n"));
  else await insert(page, NOTE_KEYS);
  if (width === 1440) await page.keyboard.press("Escape");
  await expect(editor(page)).toHaveText(NOTE_TEXT);
}

console.log(`Touring ${url} (${mode ?? "not started by start.sh"}); evidence in ${relative(ROOT, dir)}`);
const session = await open(url);
const { page } = session;
try {
  if (wants("vim")) {
    await check("vim", "/new opens an empty note in Insert mode", async () => {
      const id = await openNew(page);
      await expect(vimMode(page)).toHaveText("Insert");
      return `note ${id}`;
    });
    await check("vim", "Insert mode types every character", async () => {
      await insert(page, NOTE_KEYS);
      // Exact text, line by line: the list continued itself and nothing was lost or doubled.
      await expect(editor(page).locator(".cm-line")).toHaveText(NOTE_LINES);
    });
    await check("vim", "Escape enters Normal mode and motions edit (ggwcw)", async () => {
      await normal(page, "ggwcwChecked");
      await page.keyboard.press("Escape");
      await expect(vimMode(page)).toHaveText("Normal");
      await expect(editor(page).locator(".cm-line").first()).toHaveText("# Checked Monotes");
    });
    await check("vim", "Ex :s/Checked/Verified/ substitutes", async () => {
      await ex(page, "s/Checked/Verified/");
      await expect(editor(page).locator(".cm-line").first()).toHaveText("# Verified Monotes");
      await expect(editor(page)).toBeFocused();
    });
    await check("vim", "Ex :w saves and says so", async () => {
      await ex(page, "w");
      await expect(toast(page, "Saved")).toBeVisible();
      evidence.push(await shoot(page, dir, "vim-normal-after-w"));
    });
  } else {
    await typeNote(page);
  }

  if (wants("chrome")) {
    await check("chrome", "status line shows mode, words, cursor and sync state", async () => {
      await expect(hud(page)).toBeVisible();
      await expect(vimMode(page)).toHaveText("Normal");
      await expect(syncStatus(page)).toHaveText(mode === "signed-in" ? /Local only|Synced/ : "Local only");
      await expect(hud(page)).toContainText(/\d+ words/);
      await expect(hud(page).getByLabel(/^Line \d+, column \d+$/)).toBeVisible();
      return (await hud(page).innerText()).replace(/\s+/g, " ").trim();
    });
    await check("chrome", "status line mutes while typing and returns on Escape", async () => {
      await page.keyboard.type("Go");
      await page.keyboard.type("more text", { delay: 15 });
      await expect(hud(page)).toHaveAttribute("data-muted", "true");
      await page.keyboard.press("Escape");
      await expect(hud(page)).not.toHaveAttribute("data-muted", "true");
      await normal(page, "u");
    });
    await check("chrome", "hovering shows the note's actions", async () => {
      const names = await hoverActions(page);
      for (const name of ["Preview Markdown", "Open Agent access"]) expect(names).toContain(name);
      evidence.push(await shoot(page, dir, "chrome-hover-actions"));
      return names.join(", ");
    });
  }

  if (wants("palette")) {
    await check("palette", "Cmd/Ctrl+K opens the palette with the note's actions", async () => {
      await editor(page).click();
      await page.keyboard.press("Escape");
      const input = await openPalette(page);
      await expect(palette(page).getByRole("option", { name: "Preview Markdown" })).toBeVisible();
      await input.fill("preview");
      await expect(palette(page).getByRole("option", { name: "Preview Markdown" })).toHaveAttribute("aria-selected", "true");
      evidence.push(await shoot(page, dir, "palette-preview"));
    });
    await check("palette", "Escape closes it and gives the keys back to the note", async () => {
      await page.keyboard.press("Escape");
      await expect(palette(page)).toBeHidden();
      await expect(editor(page)).toBeFocused();
    });
  }

  if (wants("preview")) {
    await check("preview", "Ex :prev renders the note as Markdown", async () => {
      await ex(page, "prev");
      await expect(preview(page).getByRole("heading", { level: 1 })).toHaveText(/Monotes/);
      await expect(preview(page).getByRole("checkbox", { name: "Done" })).toBeChecked();
      await expect(viewStatus(page)).toHaveText("Preview");
      evidence.push(await shoot(page, dir, "preview"));
    });
    await check("preview", "Escape returns to the editor", async () => {
      await page.keyboard.press("Escape");
      await expect(preview(page)).toBeHidden();
      await expect(editor(page)).toBeFocused();
    });
  }
} finally {
  await session.finish();
}

if (wants("matrix")) {
  await check("matrix", "note at 1440 and 390, light and dark", async () => {
    const paths = await shootMatrix(url, dir, "note", (p, width) => typeNote(p, width));
    evidence.push(...paths);
    return `${paths.length} screenshots`;
  });
}

if (wants("video")) {
  await check("video", "short recording of typing, Normal mode, preview and the palette", async () => {
    const rec = await open(url, { videoDir: dir });
    try {
      await openNew(rec.page);
      await insert(rec.page, "# A short video\n\nInsert mode, then Normal mode.");
      await normal(rec.page, "gg");
      await ex(rec.page, "prev");
      await expect(preview(rec.page)).toBeVisible();
      await rec.page.waitForTimeout(800);
      await rec.page.keyboard.press("Escape");
      await openPalette(rec.page);
      await rec.page.waitForTimeout(800);
      await rec.page.keyboard.press("Escape");
      await rec.page.waitForTimeout(400);
    } finally {
      const video = await rec.finish("video.webm");
      if (video) evidence.push(video);
    }
  });
}

if (wants("signed-in")) {
  const alice = await open(url, { returning: true });
  try {
    await check("signed-in", "alice@test.local signs in on the private backend", async () => {
      if (mode !== "signed-in") throw new Error("server wasn't started with start.sh --signed-in");
      await signIn(alice.page);
    });
    await check("signed-in", "Ex :sync uploads a note and the status line says Synced", async () => {
      await openNew(alice.page);
      await insert(alice.page, "Synced from the verification tour.");
      await ex(alice.page, "sync");
      const dialog = alice.page.getByRole("dialog", { name: "Sync note to cloud" });
      await dialog.getByRole("button", { name: "Sync to cloud" }).click();
      await expect(syncStatus(alice.page)).toHaveText("Synced", { timeout: 30_000 });
      evidence.push(await shoot(alice.page, dir, "signed-in-synced"));
    });
    await check("signed-in", "a second device signed in as alice lists the note", async () => {
      const other = await open(url);
      try {
        await signIn(other.page);
        const list = other.page.getByRole("region", { name: "Your Notes", exact: true });
        await expect(list.getByRole("link", { name: /Synced from the verification tour/ })).toBeVisible({ timeout: 30_000 });
        evidence.push(await shoot(other.page, dir, "signed-in-second-device"));
      } finally {
        await other.finish();
      }
    });
  } finally {
    await alice.finish();
  }
}

const failed = results.filter((r) => !r.ok);
const report = [
  `# Verification tour`,
  ``,
  `- Server: ${url} (${mode ?? "not started by start.sh"})`,
  `- Commit: ${execFileSync("git", ["-C", ROOT, "rev-parse", "--short", "HEAD"]).toString().trim()}`,
  `- Result: ${results.length - failed.length}/${results.length} checks passed`,
  ``,
  `| Section | Check | Result |`,
  `| --- | --- | --- |`,
  ...results.map((r) => `| ${r.section} | ${r.check} | ${r.ok ? "ok" : "FAIL"}${r.detail ? `: ${r.detail.replaceAll("|", "\\|")}` : ""} |`),
  ``,
  `## Evidence`,
  ``,
  ...evidence.map((path) => `- ${relative(dir, path)}`),
  ``,
].join("\n");
writeFileSync(join(dir, "report.md"), report);
console.log(`\n${results.length - failed.length}/${results.length} checks passed. Report: ${relative(ROOT, join(dir, "report.md"))}`);
process.exit(failed.length ? 1 : 0);
