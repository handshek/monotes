import { expect, test } from "@playwright/test";
import { editor, markReturning, readStoredNote } from "./notes-helpers";

const promise = "A note taker that feels like a text editor.";

test("a first visit to / shows the landing page, and the note list once a note exists", async ({ page }) => {
  const response = await page.goto("/");
  // Server-rendered, so the promise is in the HTML before any script runs.
  expect(await response?.text()).toContain(promise);
  await expect(page.getByRole("heading", { level: 1 })).toHaveText(promise);
  await expect(page).toHaveURL(/\/$/);

  await page.getByRole("link", { name: "Open a blank note", exact: true }).first().click();
  await expect(page).toHaveURL(/\/[0-9A-Za-z]{10}$/);
  const welcome = page.getByRole("dialog", { name: "Welcome to Monotes" });
  await expect(welcome).toBeVisible();
  await welcome.getByRole("button", { name: "Start writing", exact: true }).click();
  // A new note is saved once something is typed in it.
  await editor(page).fill("A first note.");
  await expect.poll(() => readStoredNote(page, new URL(page.url()).pathname.slice(1))).not.toBeNull();

  await page.goto("/");
  await expect(page.getByRole("region", { name: "Your Notes", exact: true }).getByRole("link")).toHaveCount(1);
  await page.getByRole("link", { name: "About Monotes", exact: true }).click();
  await expect(page.getByRole("heading", { level: 1 })).toHaveText(promise);
});

test("a returning browser sees its notes at /, not the landing page", async ({ page, context, baseURL }) => {
  await markReturning(context, baseURL);
  await page.goto("/");
  await expect(page.getByRole("button", { name: "Create new note", exact: true })).toBeVisible();
  await expect(page.getByText(promise)).toHaveCount(0);
});

test("notes stored before the returning cookie existed bring the list back", async ({ page, context }) => {
  await page.goto("/new");
  await expect(page).toHaveURL(/\/[0-9A-Za-z]{10}$/);
  await page.getByRole("dialog", { name: "Welcome to Monotes" }).getByRole("button", { name: "Start writing", exact: true }).click();
  await editor(page).fill("Written before the cookie.");
  await expect.poll(() => readStoredNote(page, new URL(page.url()).pathname.slice(1))).not.toBeNull();
  await context.clearCookies();
  await page.goto("/");
  await expect(page.getByRole("button", { name: "Create new note", exact: true })).toBeVisible();
});

test("the header and footer links point at real sections and paths", async ({ page, isMobile }) => {
  await page.goto("/");
  const nav = page.getByRole("navigation", { name: "Landing page" });
  // A phone's header has no room for the section links, so there they are only in the footer.
  const links = isMobile ? page.getByRole("contentinfo") : nav;
  for (const [name, id] of [
    [isMobile ? "Why it exists" : "Why", "why"],
    ["Features", "features"],
    ["Questions", "questions"],
  ]) {
    await links.getByRole("link", { name, exact: true }).click();
    await expect(page).toHaveURL(new RegExp(`#${id}$`));
    await expect(page.locator(`#${id}`).getByRole("heading", { level: 2 })).toBeInViewport();
  }
  await expect(nav.getByRole("link", { name: "Sign in", exact: true })).toHaveAttribute("href", "/signin");
  await expect(page.getByRole("link", { name: "Agent docs", exact: true }).first()).toHaveAttribute("href", "/agents");
  await expect(page.getByRole("contentinfo").getByRole("link", { name: "Privacy" })).toHaveAttribute("href", "/privacy");
  await expect(page.getByRole("contentinfo").getByRole("link", { name: "Terms" })).toHaveAttribute("href", "/terms");
});

test("the product shot matches the theme and is a real picture", async ({ page, request }) => {
  await page.addInitScript(() => localStorage.setItem("monotes-theme", "dark"));
  await page.goto("/");
  const shot = page.getByRole("img", { name: /^The Monotes editor/ });
  // One picture per theme and width is in the page; only the matching one is shown.
  await expect(shot).toHaveCount(1);
  const src = await shot.getAttribute("src");
  expect(src).toMatch(/^\/landing\/editor(-phone)?-dark\.webp$/);
  const picture = await request.get(src!);
  expect(picture.status()).toBe(200);
  expect(picture.headers()["content-type"]).toBe("image/webp");
});
