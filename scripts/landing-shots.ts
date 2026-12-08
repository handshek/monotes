/*
 * Retakes the landing page's product shots (public/landing/editor*.webp) from a running Monotes.
 *
 *   bun run dev -- --port 3000            # or a production build: bun run build && bun run start
 *   bun scripts/landing-shots.ts          # --url http://localhost:3000 by default
 *   bun scripts/landing-shots.ts --url http://localhost:3614 --out /tmp/shots
 *
 * Run it after a change to the note screen, look at the four files, and commit them. It writes the notes by typing
 * into a fresh browser profile, so nothing personal can end up in a shot.
 *
 * The sizes are the ones about/page.tsx declares on <Shot>: change them there and here together.
 */
import { chromium, expect, type Page } from "@playwright/test";
import { mkdir, writeFile } from "node:fs/promises";
import { join } from "node:path";
import sharp from "sharp";

function flag(name: string, fallback: string) {
  const at = process.argv.indexOf(`--${name}`);
  return at >= 0 && process.argv[at + 1] ? process.argv[at + 1] : fallback;
}

const baseURL = flag("url", process.env.MONOTES_BASE_URL ?? "http://localhost:3000");
const outDir = flag("out", join(import.meta.dirname, "..", "public", "landing"));

/* Every shot is taken at 2x. The files are width x 2 by height x 2 pixels. */
const SCALE = 2;
const shots = [
  // The wide shot, with the sidebar open.
  { name: "editor", width: 1120, height: 640 },
  // The shot phones get: the note alone. Still a keyboard and mouse, so the status line has its Vim mode.
  { name: "editor-phone", width: 560, height: 380 },
] as const;
const themes = ["light", "dark"] as const;

/* Oldest first: the sidebar lists the newest on top, and the last one stays open. */
const notes = [
  "# Packing list\n\n- passport, charger, the good headphones\n- two books, one of them short",
  "# Books to read\n\n- the one about lighthouses\n- anything Sam lends me",
  "# Ideas\n\n- weekend: fix the bike, call mum\n- gift for Priya: the blue teapot\n- idea: cache search results per device\n- ask Sam about the allotment",
];

const editor = (page: Page) => page.locator('.cm-content[contenteditable="true"]');
const hud = (page: Page) => page.locator('[data-slot="note-hud"]');
const actions = (page: Page) => page.getByRole("toolbar", { name: "Note actions" });

async function writeNote(page: Page, text: string) {
  await page.goto("/new");
  await expect(page).toHaveURL(/\/(?!new$)[A-Za-z0-9_-]+$/, { timeout: 30_000 });
  await expect(editor(page)).toBeFocused();
  // fill, not typing: Enter after a list item would add a second marker.
  await editor(page).fill(text);
  await expect(hud(page)).toContainText("Edited just now");
}

/* Lossless WebP, as small as the encoder gets it. sharp is the copy Next installs for its own image pipeline. */
const toLosslessWebp = (png: Buffer) => sharp(png).removeAlpha().webp({ lossless: true, effort: 6 }).toBuffer();

await mkdir(outDir, { recursive: true });
const browser = await chromium.launch();
try {
  for (const shot of shots) {
    for (const theme of themes) {
      const context = await browser.newContext({
        baseURL,
        viewport: { width: shot.width, height: shot.height },
        deviceScaleFactor: SCALE,
        colorScheme: theme,
        reducedMotion: "reduce",
      });
      await context.addInitScript((value) => {
        localStorage.setItem("monotes-welcome-dismissed", "true");
        localStorage.setItem("monotes-theme", value);
        // next dev's floating indicator isn't part of the app.
        document.addEventListener("DOMContentLoaded", () => {
          const style = document.createElement("style");
          style.textContent = "nextjs-portal { display: none !important; }";
          document.head.append(style);
        });
      }, theme);
      await context.addCookies([{ name: "monotes-returning", value: "1", url: baseURL }]);
      const page = await context.newPage();

      for (const note of notes) await writeNote(page, note);

      // A calm moment: Normal mode, cursor on the title, the status line back at full strength.
      await page.keyboard.press("Escape");
      await page.keyboard.type("gg");
      await expect(page.getByRole("status", { name: "Vim mode", exact: true })).toHaveText("Normal");
      await expect(hud(page)).not.toHaveAttribute("data-muted", "true");
      await expect(page.locator("html")).toHaveClass(new RegExp(`\\b${theme}\\b`));

      // The pointer has just moved and come to rest in the note, clear of the buttons: the action icons are
      // shown, with no tooltip or hover fill.
      await page.mouse.move(shot.width / 2, shot.height / 2);
      await page.mouse.move(shot.width / 2 + 40, shot.height / 2 + 20, { steps: 4 });
      await expect(actions(page).locator("> div")).toHaveCSS("opacity", "1");
      await page.evaluate(() => document.fonts.ready);
      await expect(page.locator('[data-slot="tooltip-content"]')).toHaveCount(0);

      const png = await page.screenshot({ animations: "disabled", caret: "initial" });
      const webp = await toLosslessWebp(png);
      const file = join(outDir, `${shot.name}-${theme}.webp`);
      await writeFile(file, webp);
      console.log(`${file}  ${shot.width * SCALE}x${shot.height * SCALE}  ${(webp.length / 1024).toFixed(1)} kB`);
      await context.close();
    }
  }
} finally {
  await browser.close();
}
