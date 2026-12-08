/*
 * Playwright helpers for driving a running Monotes the way a person does. Import them from a script of your own:
 *
 *   import { open, openNew, insert, normal, ex, shoot } from "./monotes";
 *
 * Every locator here is one the app's own specs use (tests/notes-helpers.ts, tests/quiet-editor.spec.ts), so a
 * renamed control breaks the specs and these helpers together.
 */
import { chromium, devices, expect, type Browser, type BrowserContext, type Page } from "@playwright/test";
import { execFileSync } from "node:child_process";
import { existsSync, mkdirSync, readFileSync, readdirSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

export const ROOT = execFileSync("git", ["rev-parse", "--show-toplevel"], { cwd: import.meta.dirname }).toString().trim();

/* The URL of this checkout's verification server: --url, MONOTES_URL, or the one run start.sh recorded. */
export function serverUrl(argv = process.argv): string {
  const flag = argv.indexOf("--url");
  if (flag >= 0 && argv[flag + 1]) return argv[flag + 1];
  if (process.env.MONOTES_URL) return process.env.MONOTES_URL;
  const runs = join(tmpdir(), "verify-monotes");
  const mine = existsSync(runs)
    ? readdirSync(runs).filter((port) => {
        const root = join(runs, port, "root");
        return existsSync(root) && readFileSync(root, "utf8").trim() === ROOT;
      })
    : [];
  if (mine.length !== 1) throw new Error(`Expected one run from this checkout in ${runs}, found ${mine.length}; pass --url.`);
  return `http://localhost:${mine[0]}`;
}

/* The mode start.sh ran the server in, or null for a server it didn't start. */
export function serverMode(url: string): "plain" | "signed-in" | null {
  const file = join(tmpdir(), "verify-monotes", new URL(url).port, "mode");
  return existsSync(file) ? (readFileSync(file, "utf8").trim() as "plain" | "signed-in") : null;
}

/* A fresh evidence folder under .audit/verify (gitignored). Cleanup never removes it. */
export function evidenceDir(name: string): string {
  const stamp = new Date().toISOString().replace(/[:.]/g, "-").slice(0, 19);
  const dir = join(ROOT, ".audit", "verify", `${stamp}-${name}`);
  mkdirSync(dir, { recursive: true });
  return dir;
}

export type Theme = "light" | "dark";
export interface OpenOptions {
  /* 1440 is the desktop width (900 tall); 390 is an iPhone 13 with touch, where Vim is off. */
  width?: 1440 | 390;
  theme?: Theme;
  /* Record the whole context to a .webm in this folder; call finish() to save it. */
  videoDir?: string;
  /* Count as a returning visitor, so / lists notes instead of showing the landing page. */
  returning?: boolean;
}

export interface Session {
  browser: Browser;
  context: BrowserContext;
  page: Page;
  /* Closes everything and returns the video's path, if one was recorded. */
  finish: (videoName?: string) => Promise<string | undefined>;
}

/* A clean browser profile: empty IndexedDB, welcome dialog dismissed, theme set before the first paint. */
export async function open(baseURL: string, options: OpenOptions = {}): Promise<Session> {
  const { width = 1440, theme = "light", videoDir, returning = true } = options;
  const browser = await chromium.launch();
  const shape = width === 390 ? { ...devices["iPhone 13"], viewport: { width: 390, height: 844 } } : { viewport: { width: 1440, height: 900 } };
  const context = await browser.newContext({
    ...shape,
    baseURL,
    recordVideo: videoDir ? { dir: videoDir, size: shape.viewport } : undefined,
  });
  await context.addInitScript((value) => {
    localStorage.setItem("monotes-welcome-dismissed", "true");
    localStorage.setItem("monotes-theme", value);
    // Hide next dev's floating indicator: it isn't part of the app and covers the sidebar's footer.
    document.addEventListener("DOMContentLoaded", () => {
      const style = document.createElement("style");
      style.textContent = "nextjs-portal { display: none !important; }";
      document.head.append(style);
    });
  }, theme);
  if (returning) await context.addCookies([{ name: "monotes-returning", value: "1", url: baseURL }]);
  const page = await context.newPage();
  const finish = async (videoName?: string) => {
    const video = page.video();
    await context.close();
    let saved: string | undefined;
    if (video && videoDir) {
      saved = join(videoDir, videoName ?? "video.webm");
      await video.saveAs(saved);
      await video.delete();
    }
    await browser.close();
    return saved;
  };
  return { browser, context, page, finish };
}

export const editor = (page: Page) => page.locator('.cm-content[contenteditable="true"]');
export const hud = (page: Page) => page.locator('[data-slot="note-hud"]');
export const vimMode = (page: Page) => page.getByRole("status", { name: "Vim mode", exact: true });
export const syncStatus = (page: Page) => page.getByRole("status", { name: "Sync status", exact: true });
export const viewStatus = (page: Page) => page.getByRole("status", { name: "View", exact: true });
export const actions = (page: Page) => page.getByRole("toolbar", { name: "Note actions" });
export const palette = (page: Page) => page.getByRole("dialog", { name: "Search notes", exact: true });
export const preview = (page: Page) => page.getByRole("article", { name: "Note preview" });
export const toast = (page: Page, title: string) =>
  page.getByRole("region", { name: "Notifications" }).getByText(title, { exact: true });

/* Opens /new, which makes an empty local note and lands on /<id> in Insert mode. Returns the note's id. */
export async function openNew(page: Page): Promise<string> {
  await page.goto("/new");
  await expect(page).toHaveURL(/\/(?!new$)[A-Za-z0-9_-]+$/, { timeout: 30_000 });
  await expect(editor(page)).toBeVisible();
  await expect(editor(page)).toBeFocused();
  return new URL(page.url()).pathname.slice(1);
}

/* Types into the note in Insert mode, entering it with `A` (append at line end) from Normal mode if needed. */
export async function insert(page: Page, text: string) {
  if ((await vimMode(page).count()) && (await vimMode(page).textContent()) !== "Insert") {
    await page.keyboard.press("Escape");
    await page.keyboard.type("A");
    await expect(vimMode(page)).toHaveText("Insert");
  }
  await page.keyboard.type(text, { delay: 15 });
}

/* Presses Escape, then types Normal-mode keys such as "gg0dw". */
export async function normal(page: Page, keys: string) {
  await page.keyboard.press("Escape");
  await expect(vimMode(page)).toHaveText("Normal");
  await page.keyboard.type(keys, { delay: 20 });
}

/* Runs an Ex command from Normal mode: ex(page, "s/a/b/"), ex(page, "w"), ex(page, "prev"). */
export async function ex(page: Page, command: string) {
  await page.keyboard.press("Escape");
  await editor(page).pressSequentially(`:${command}`, { delay: 20 });
  await page.keyboard.press("Enter");
}

/* Hovers the note's action icons (they fade while typing) and returns their accessible names. */
export async function hoverActions(page: Page): Promise<string[]> {
  const bar = actions(page);
  const box = await bar.boundingBox();
  if (box) await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
  await expect(bar.locator("> div")).toHaveCSS("opacity", "1");
  return bar.getByRole("button").evaluateAll((buttons) => buttons.map((b) => b.getAttribute("aria-label") ?? b.textContent ?? ""));
}

/* Opens the Cmd/Ctrl+K palette from wherever focus is and returns its combobox. */
export async function openPalette(page: Page) {
  await page.keyboard.press("ControlOrMeta+k");
  const input = palette(page).getByRole("combobox", { name: "Search notes", exact: true });
  await expect(input).toBeFocused();
  return input;
}

/* Signs in on a server started with start.sh --signed-in. alice@ and bob@test.local have buttons; any email works. */
export async function signIn(page: Page, email = "alice@test.local") {
  await page.goto("/signin");
  if (email === "alice@test.local" || email === "bob@test.local") {
    await page.getByRole("button", { name: `Sign in as ${email}`, exact: true }).click();
  } else {
    await page.getByLabel("Test email").fill(email);
    await page.getByRole("button", { name: "Test sign in", exact: true }).click();
  }
  await expect(page).toHaveURL(/\/$/, { timeout: 30_000 });
  await expect(page.getByRole("button", { name: "Sign out" })).toBeAttached({ timeout: 30_000 });
}

/* A screenshot of what the person sees right now. */
export async function shoot(page: Page, dir: string, name: string) {
  const path = join(dir, `${name}.png`);
  await page.screenshot({ path, animations: "disabled" });
  return path;
}

/*
 * The same state at 1440 and 390, light and dark: four fresh profiles, each brought to the state by `setup`.
 * Returns the paths, named <name>-<width>-<theme>.png.
 */
export async function shootMatrix(
  baseURL: string,
  dir: string,
  name: string,
  setup: (page: Page, width: 1440 | 390) => Promise<void>,
) {
  const paths: string[] = [];
  for (const width of [1440, 390] as const) {
    for (const theme of ["light", "dark"] as const) {
      const session = await open(baseURL, { width, theme });
      try {
        await setup(session.page, width);
        await expect(session.page.locator("html")).toHaveClass(new RegExp(`\\b${theme}\\b`));
        paths.push(await shoot(session.page, dir, `${name}-${width}-${theme}`));
      } finally {
        await session.finish();
      }
    }
  }
  return paths;
}
