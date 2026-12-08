import { expect, test } from "@playwright/test";
import { capture, createNote, editor, toastTitle, waitForStoredContent } from "./notes-helpers";

const NOTE = [
  "# Launch plan",
  "",
  "| Step | Owner |",
  "| --- | --- |",
  "| Ship | Ada |",
  "",
  "- [x] Write spec",
  "- [ ] Review",
  "",
  "```",
  "bun run build",
  "```",
  "",
  "Read [the guide](https://docs.example/guide) and [this](javascript:window.__pwned=1).",
  '<img src=x onerror="window.__pwned=1"><script>window.__pwned=1</script>',
].join("\n");

test("preview renders the note read-only and safely, and returns to the editor", async ({ page, isMobile }, testInfo) => {
  await page.addInitScript(() => localStorage.setItem("monotes-welcome-dismissed", "true"));
  const id = await createNote(page);
  await editor(page).fill(NOTE);
  await waitForStoredContent(page, id, NOTE);

  const toggle = page.getByRole("button", { name: "Preview Markdown", exact: true });
  await toggle.click();
  const preview = page.getByRole("article", { name: "Note preview" });
  await expect(preview.getByRole("heading", { name: "Launch plan", level: 1 })).toBeVisible();
  await expect(preview.getByRole("cell", { name: "Ada" })).toBeVisible();
  await expect(preview.getByRole("checkbox", { name: "Done" })).toBeChecked();
  await expect(preview.getByRole("checkbox", { name: "To do" })).not.toBeChecked();
  await expect(preview.locator("pre")).toHaveText("bun run build");
  const link = preview.getByRole("link", { name: "the guide" });
  await expect(link).toHaveAttribute("href", "https://docs.example/guide");
  await expect(link).toHaveAttribute("rel", "noopener noreferrer");
  await expect(link).toHaveAttribute("target", "_blank");
  await expect(preview.getByRole("link", { name: "this" })).toHaveCount(0);
  await expect(preview.locator("img, script")).toHaveCount(0);
  expect(await page.evaluate(() => (window as { __pwned?: number }).__pwned)).toBeUndefined();
  await expect(editor(page)).toBeHidden();
  await capture(page, testInfo, "markdown-preview");

  await page.getByRole("button", { name: "Back to editing", exact: true }).click();
  await expect(preview).toBeHidden();
  await expect(editor(page)).toBeVisible();
  await expect(editor(page)).toBeFocused();

  if (isMobile) return;
  // Shortcut in, Cmd/Ctrl+S still saves, Esc out.
  await page.keyboard.press("ControlOrMeta+Alt+KeyP");
  await expect(preview).toBeVisible();
  await expect(preview).toBeFocused();
  await page.keyboard.press("ControlOrMeta+KeyS");
  await expect(toastTitle(page, "Saved")).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(preview).toBeHidden();
  await expect(editor(page)).toBeFocused();
  // Vim's :preview, from Normal mode.
  await editor(page).press("Escape");
  await editor(page).pressSequentially(":preview", { delay: 30 });
  await page.keyboard.press("Enter");
  await expect(preview).toBeVisible();
  await page.keyboard.press("ControlOrMeta+Alt+KeyP");
  await expect(preview).toBeHidden();
  await expect(editor(page)).toHaveText(NOTE.replaceAll("\n", ""));
});
