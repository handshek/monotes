import { expect, test } from "@playwright/test";
import { createNote, editor } from "./notes-helpers";

test("pages send security headers and load without policy violations", async ({ page, isMobile }) => {
  const violations: string[] = [];
  page.on("console", (message) => {
    if (/Content[- ]Security[- ]Policy/i.test(message.text())) violations.push(message.text());
  });
  await page.addInitScript(() => {
    document.addEventListener("securitypolicyviolation", (event) => {
      console.error(`Content-Security-Policy violation: ${event.violatedDirective} ${event.blockedURI}`);
    });
  });

  const response = await page.goto("/");
  const headers = response!.headers();
  expect(headers["content-security-policy"]).toMatch(/script-src 'self' 'nonce-[^']+' 'strict-dynamic'/);
  expect(headers["content-security-policy"]).toContain("frame-ancestors 'none'");
  expect(headers["x-content-type-options"]).toBe("nosniff");
  expect(headers["referrer-policy"]).toBe("strict-origin-when-cross-origin");

  await createNote(page);
  if (!isMobile) await editor(page).press("i");
  await editor(page).pressSequentially("Policy check", { delay: 20 });
  await expect(editor(page)).toContainText("Policy check");
  await page.reload();
  await expect(editor(page)).toContainText("Policy check");
  await page.goto("/signin");
  await expect(page.getByRole("button", { name: /Google/ })).toBeVisible();

  expect(violations).toEqual([]);
});
