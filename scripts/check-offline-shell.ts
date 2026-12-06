import { chromium, webkit, devices, expect } from "@playwright/test";
import { mkdir, writeFile } from "node:fs/promises";
import { createNote, editor, waitForStoredContent } from "../tests/notes-helpers";

const baseURL = process.env.MONOTES_BASE_URL ?? "http://127.0.0.1:3107";
const evidenceDir = process.env.MONOTES_EVIDENCE_DIR ?? ".audit/overnight/offline-shell";
await mkdir(evidenceDir, { recursive: true });
const results = [];

for (const name of ["desktop-chromium", "mobile-webkit"] as const) {
  const browser = await (name === "desktop-chromium" ? chromium : webkit).launch();
  const context = await browser.newContext({
    baseURL,
    ...(name === "desktop-chromium"
      ? { viewport: { width: 1440, height: 900 } }
      : devices["iPhone 13"]),
  });
  try {
    const page = await context.newPage();
    const id = await createNote(page);
    await editor(page).fill("Offline reload characterization note.");
    await waitForStoredContent(page, id, "Offline reload characterization note.");
    // A returning visitor: the service worker has installed and holds the offline shell.
    await page.evaluate(() => navigator.serviceWorker.ready);
    await expect.poll(() => page.evaluate(() => Boolean(navigator.serviceWorker.controller))).toBe(true);
    await context.setOffline(true);
    let reloadError: string | null = null;
    let servedByWorker = false;
    try {
      const response = await page.reload({ waitUntil: "load", timeout: 10_000 });
      servedByWorker = response?.fromServiceWorker() ?? false;
    } catch (error) {
      reloadError = error instanceof Error ? error.message : String(error);
    }
    // A browser can keep the old document after a failed navigation, so only a fresh load counts.
    const editorAvailableOffline =
      reloadError === null &&
      (await editor(page).textContent({ timeout: 5_000 }).catch(() => null)) === "Offline reload characterization note.";
    await page.screenshot({ path: `${evidenceDir}/${name}-offline-reload.png`, fullPage: true });
    await context.setOffline(false);
    await page.goto(`/${id}`);
    await expect(editor(page)).toHaveText("Offline reload characterization note.");
    results.push({ name, navigationSucceeded: reloadError === null, servedByWorker, editorAvailableOffline, reloadError, contentRecoveredAfterReconnect: true });
  } finally {
    await browser.close();
  }
}

await writeFile(`${evidenceDir}/report.json`, JSON.stringify(results, null, 2) + "\n");
console.log(JSON.stringify(results, null, 2));
if (results.some((result) => !result.navigationSucceeded || !result.servedByWorker || !result.editorAvailableOffline)) {
  process.exitCode = 1;
}
