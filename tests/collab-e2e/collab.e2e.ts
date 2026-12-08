import { devices, expect, test, type APIRequestContext, type Browser, type BrowserContext, type Locator, type Page } from "@playwright/test";
import { execFile } from "node:child_process";
import { mkdtemp, readFile, readdir, rm, stat } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { capture, createNote, editor, readStoredNote, waitForStoredContent } from "../notes-helpers";

/*
 * Real-browser collaboration: the production app, editor and session code
 * against an isolated local Convex backend (see scripts/collab-e2e.sh).
 * The agent is played by plain HTTP requests to the Monotes agent API.
 */

const liveEditor = (page: Page) => page.locator('.cm-content[data-collab="true"]');
/* The note's status line, at the bottom of its column, reports a connected note's connection or a note's sync. */
const noteHud = (page: Page) => page.locator('[data-slot="note-hud"]');
const sharingStatus = (page: Page) => noteHud(page).getByRole("status", { name: "Connection status" });
const syncStatus = (page: Page) => noteHud(page).getByRole("status", { name: "Sync status" });

/*
 * Run one of the note's hover actions ("Open Agent access", "Sync to cloud", "Stop syncing", ...). The icons hide
 * while someone types; moving the pointer onto one brings them back, as it does for a person.
 */
const noteActionButton = (page: Page, name: string) =>
  page.getByRole("toolbar", { name: "Note actions" }).getByRole("button", { name, exact: true });

async function noteAction(page: Page, name: string) {
  const button = noteActionButton(page, name);
  await button.hover();
  await button.click();
}

async function signIn(page: Page, label: string, email = `${label}-${Date.now()}@example.test`) {
  await page.goto("/signin");
  await page.getByLabel("Test email").fill(email);
  await page.getByRole("button", { name: "Test sign in" }).click();
  await expect(page).toHaveURL(/\/$/);
  await expect(page.getByRole("button", { name: "Sign out" })).toBeAttached();
  return email;
}

/* Share the open note with agents and wait for the dialog to reopen in the live editor. */
async function allowAgents(page: Page) {
  await noteAction(page, "Open Agent access");
  await page.getByRole("dialog", { name: "Agent access" }).getByRole("button", { name: "Allow agents on this note" }).click();
  await expect(liveEditor(page)).toBeVisible();
  const dialog = page.getByRole("dialog", { name: "Agent access" });
  await expect(dialog.getByRole("heading", { name: "Agent setup" })).toBeVisible();
  return dialog;
}

/* Connect the open note through the manual key path and grant access. Returns the key. */
async function shareWithAgent(page: Page, access: "edit" | "read" = "edit") {
  const dialog = await allowAgents(page);
  await dialog.getByText("Set up manually with a key instead").click();
  await dialog.getByRole("button", { name: "Create agent key" }).click();
  const token = (await dialog.getByLabel("Agent key").textContent())?.trim() ?? "";
  expect(token).toMatch(/^mna_/);
  await dialog.getByRole("button", { name: "I’ve saved the key" }).click();
  await dialog.getByRole("combobox", { name: "Access for Claude Code" }).selectOption(access);
  await expect(dialog.getByRole("combobox", { name: "Access for Claude Code" })).toHaveValue(access);
  await page.keyboard.press("Escape");
  await expect(sharingStatus(page)).toHaveText("Live");
  return token;
}

function agentApi(request: APIRequestContext, token: string) {
  const headers = { Authorization: `Bearer ${token}` };
  return {
    read: async (id: string) => {
      const response = await request.get(`/api/agent/v1/notes/${id}`, { headers });
      return { status: response.status(), json: await response.json() };
    },
    edit: async (id: string, body: unknown) => {
      const response = await request.patch(`/api/agent/v1/notes/${id}`, {
        headers: { ...headers, "Content-Type": "application/json" },
        data: body,
      });
      return { status: response.status(), json: await response.json() };
    },
  };
}

/* Add to the end of the line from Vim's normal mode, as a person would. */
async function appendInVim(page: Page, text: string) {
  await editor(page).click();
  await page.keyboard.press("Escape");
  await page.keyboard.press("A");
  await page.keyboard.type(text);
  await page.keyboard.press("Escape");
}

async function editorText(page: Page) {
  return page.evaluate(() => {
    const lines = Array.from(document.querySelectorAll('.cm-content[data-collab="true"] .cm-line'));
    return lines.map((line) => line.textContent ?? "").join("\n");
  });
}

const START = "# Release plan\n\n## Testing\nTBD\n\n## Notes\n";

test("a person types in Vim while their agent edits another section", async ({ page, request }, testInfo) => {
  await signIn(page, "vim");
  const id = await createNote(page);
  await editor(page).fill(START);
  await waitForStoredContent(page, id, START);
  const token = await shareWithAgent(page);
  const agent = agentApi(request, token);

  // The agent reads first; its edit lands only after the person has typed more.
  const before = await agent.read(id);
  expect(before.status).toBe(200);
  expect(before.json.note.content).toBe(START);

  await liveEditor(page).click();
  await page.keyboard.press("Escape");
  await page.keyboard.press("G");
  await page.keyboard.press("i");
  const sentence = "Typed by a person while the agent works.";
  const typing = page.keyboard.type(sentence, { delay: 45 });
  const agentEdit = (async () => {
    await page.waitForTimeout(500);
    return agent.edit(id, {
      version: before.json.note.version,
      requestId: `vim-${Date.now()}`,
      edits: [{ type: "replace", old: "## Testing\nTBD", new: "## Testing\n- Parser unit tests" }],
    });
  })();
  const [, edited] = await Promise.all([typing, agentEdit]);
  expect(edited.status).toBe(200);

  await expect(liveEditor(page)).toContainText("- Parser unit tests");
  await expect(liveEditor(page)).toContainText(sentence);
  const mark = page.locator(".cm-agent-edit").first();
  await expect(mark).toHaveAttribute("title", "Edited by Claude Code");
  await expect(page.getByText("Claude Code edited this note")).toBeVisible();

  // Still in insert mode: these keys insert text instead of running commands.
  await page.keyboard.type(" ok");
  await expect(liveEditor(page)).toContainText(`${sentence} ok`);
  await expect(page.locator(".cm-fat-cursor")).toHaveCount(0);
  await capture(page, testInfo, "agent-edit-while-typing-in-vim");

  // Undo in normal mode takes back only the person's own typing; the agent's
  // section is not in this editor's history. Redo brings the typing back.
  await page.keyboard.press("Escape");
  for (let i = 0; i < 10 && (await editorText(page)).includes("Typed by a person"); i++) {
    await page.keyboard.press("u");
  }
  await expect.poll(() => editorText(page)).not.toContain("Typed by a person");
  await expect(liveEditor(page)).toContainText("## Testing- Parser unit tests");
  for (let i = 0; i < 10 && !(await editorText(page)).includes(`${sentence} ok`); i++) {
    await page.keyboard.press("Control+r");
  }
  await expect.poll(() => editorText(page)).toContain(`${sentence} ok`);
  await expect(liveEditor(page)).toContainText("- Parser unit tests");

  await expect(sharingStatus(page)).toHaveText("Live");
  const expected = "# Release plan\n\n## Testing\n- Parser unit tests\n\n## Notes\nTyped by a person while the agent works. ok";
  await expect.poll(() => editorText(page)).toBe(expected);
  await expect.poll(async () => (await agent.read(id)).json.note.content).toBe(expected);

  await page.reload();
  await expect(liveEditor(page)).toBeVisible();
  await expect.poll(() => editorText(page)).toBe(expected);
});

test("typing not yet confirmed by the server survives a reload exactly once", async ({ page, context, request }) => {
  await signIn(page, "reload");
  const id = await createNote(page);
  await editor(page).fill("Start\n");
  await waitForStoredContent(page, id, "Start\n");
  const token = await shareWithAgent(page);

  await context.setOffline(true);
  await liveEditor(page).click();
  await page.keyboard.press("Escape");
  await page.keyboard.press("G");
  await page.keyboard.press("i");
  await page.keyboard.type("written offline", { delay: 20 });
  await expect(sharingStatus(page)).toHaveText("Offline · saved on this device");
  await expect
    .poll(() =>
      page.evaluate(
        (noteId) =>
          new Promise<number>((resolve, reject) => {
            const open = indexedDB.open("monotes-db");
            open.onerror = () => reject(open.error);
            open.onsuccess = () => {
              const db = open.result;
              const all = db.transaction("collabClients").objectStore("collabClients").getAll();
              all.onsuccess = () => {
                const rows = all.result.filter((row: { noteId: string }) => row.noteId === noteId);
                resolve(rows.reduce((total: number, row: { unconfirmed: unknown[] }) => total + row.unconfirmed.length, 0));
                db.close();
              };
            };
          }),
        id,
      ),
    )
    .toBeGreaterThan(0);

  await context.setOffline(false);
  await page.reload();
  await expect(liveEditor(page)).toBeVisible();
  await expect.poll(() => editorText(page)).toBe("Start\nwritten offline");
  await expect(sharingStatus(page)).toHaveText("Live");
  await expect.poll(async () => (await agentApi(request, token).read(id)).json.note.content).toBe("Start\nwritten offline");
});

test("a stale agent edit that overlaps newer typing is refused and access can be removed", async ({ page, request }) => {
  await signIn(page, "conflict");
  const id = await createNote(page);
  await editor(page).fill("alpha\nbeta\n");
  await waitForStoredContent(page, id, "alpha\nbeta\n");
  const token = await shareWithAgent(page);
  const agent = agentApi(request, token);
  const read = await agent.read(id);

  await liveEditor(page).click();
  await page.keyboard.press("Escape");
  await page.keyboard.press("g");
  await page.keyboard.press("g");
  await page.keyboard.press("j");
  await page.keyboard.press("A");
  await page.keyboard.type(" by hand");
  await expect.poll(async () => (await agent.read(id)).json.note.content).toBe("alpha\nbeta by hand\n");

  const stale = await agent.edit(id, {
    version: read.json.note.version,
    requestId: `conflict-${Date.now()}`,
    edits: [{ type: "replace", old: "beta", new: "BETA" }],
  });
  expect(stale.status).toBe(409);
  expect(stale.json.error.code).toBe("conflict");
  await expect.poll(() => editorText(page)).toBe("alpha\nbeta by hand\n");

  await page.keyboard.press("Escape");
  await noteAction(page, "Open Agent access");
  const dialog = page.getByRole("dialog", { name: "Agent access" });
  await dialog.getByRole("combobox", { name: "Access for Claude Code" }).selectOption("none");
  await expect.poll(async () => (await agent.read(id)).status).toBe(404);
});

test("two tabs and an agent converge on the same text", async ({ page, context, request }) => {
  await signIn(page, "tabs");
  const id = await createNote(page);
  await editor(page).fill("shared\n");
  await waitForStoredContent(page, id, "shared\n");
  const token = await shareWithAgent(page);
  const second = await context.newPage();
  await second.goto(`/${id}`);
  await expect(liveEditor(second)).toBeVisible();
  await expect(sharingStatus(second)).toHaveText("Live");

  for (const [tab, text] of [[page, "first tab"], [second, "second tab"]] as const) {
    await liveEditor(tab).click();
    await tab.keyboard.press("Escape");
    await tab.keyboard.press("G");
    await tab.keyboard.press("o");
    await tab.keyboard.type(text, { delay: 15 });
  }
  const agent = agentApi(request, token);
  const read = await agent.read(id);
  expect((await agent.edit(id, { version: read.json.note.version, requestId: `tabs-${Date.now()}`, edits: [{ type: "replace", old: "shared", new: "shared by all" }] })).status).toBe(200);

  await expect.poll(() => editorText(page)).toContain("shared by all");
  await expect.poll(async () => editorText(second)).toBe(await editorText(page));
  const final = await editorText(page);
  expect(final).toContain("first tab");
  expect(final).toContain("second tab");
  await expect.poll(async () => (await agent.read(id)).json.note.content).toBe(final);
});

test("a note shared on one device opens on another, and a failed local copy can be retried", async ({ page, browser, request }) => {
  const email = await signIn(page, "device");
  const id = await createNote(page);
  await editor(page).fill("From the first device\n");
  await waitForStoredContent(page, id, "From the first device\n");
  const token = await shareWithAgent(page);

  // A second device whose note writes fail until the test allows them.
  // The failure is installed before any app script runs on every page.
  const faulty = await browser.newContext();
  try {
    await faulty.addInitScript(() => {
      const failing = window as typeof window & { __failNoteWrites?: boolean };
      failing.__failNoteWrites = true;
      localStorage.setItem("monotes-welcome-dismissed", "true");
      for (const method of ["put", "add"] as const) {
        const original = IDBObjectStore.prototype[method];
        IDBObjectStore.prototype[method] = function (this: IDBObjectStore, ...args: Parameters<typeof original>) {
          if (failing.__failNoteWrites && this.name === "notes") throw new DOMException("Injected failure", "UnknownError");
          return original.apply(this, args);
        };
      }
    });
    const device = await faulty.newPage();
    await signIn(device, "device", email);
    await device.goto(`/${id}`);
    const alert = device.getByRole("alert").filter({ hasText: "couldn’t open this note from your cloud account" });
    await expect(alert).toBeVisible();
    // Nothing was written: no empty local note stands in for the shared one.
    const stored = await device.evaluate(
      (noteId) =>
        new Promise<unknown>((resolve, reject) => {
          const open = indexedDB.open("monotes-db");
          open.onerror = () => reject(open.error);
          open.onsuccess = () => {
            const get = open.result.transaction("notes").objectStore("notes").get(noteId);
            get.onsuccess = () => resolve(get.result ?? null);
          };
        }),
      id,
    );
    expect(stored).toBeNull();
    await device.evaluate(() => {
      (window as typeof window & { __failNoteWrites?: boolean }).__failNoteWrites = false;
    });
    await alert.getByRole("button", { name: "Try again" }).click();
    await expect(liveEditor(device)).toBeVisible();
    await expect.poll(() => editorText(device)).toBe("From the first device\n");
    expect((await agentApi(request, token).read(id)).json.note.content).toBe("From the first device\n");
  } finally {
    await faulty.close();
  }
});

/* ---- One-time pairing, driven through the UI and the skill's own commands ---- */

const SKILL = path.join(__dirname, "../../public/agent-skill/SKILL.md");

/* The first shell block after a heading in the served skill. */
async function skillCommand(heading: string) {
  const skill = await readFile(SKILL, "utf8");
  const section = skill.slice(skill.indexOf(heading));
  const match = /```sh\n([\s\S]*?)```/.exec(section);
  if (!match) throw new Error(`no command after ${heading}`);
  return match[1];
}

function bash(command: string, configDir: string) {
  return new Promise<string>((resolve) => {
    execFile("bash", ["-c", command], { env: { ...process.env, MONOTES_CONFIG_DIR: configDir } }, (_error, stdout, stderr) =>
      resolve(`${stdout}${stderr}`),
    );
  });
}

async function setupMessageCode(dialog: Locator) {
  const message = (await dialog.getByLabel("Setup message").textContent()) ?? "";
  const code = /Pairing code: (mnp_[A-Za-z0-9_-]{27})/.exec(message)?.[1];
  if (!code) throw new Error("no pairing code in the setup message");
  return { message, code };
}

async function redeemCode(request: APIRequestContext, code: string) {
  const response = await request.post("/api/agent/v1/pair", { data: { code } });
  const text = await response.text();
  const key = /^MONOTES_AGENT_KEY=(mna_\S+)$/m.exec(text)?.[1] ?? "";
  return { status: response.status(), key };
}

test("a Synced note follows its owner to another device and neither copy loses text", async ({ page, browser }) => {
  const email = await signIn(page, "sync");
  const id = await createNote(page);
  await editor(page).fill("from the first device");
  await waitForStoredContent(page, id, "from the first device");
  await noteAction(page, "Sync to cloud");
  await page.getByRole("dialog", { name: "Sync note to cloud" }).getByRole("button", { name: "Sync to cloud" }).click();
  await expect(syncStatus(page)).toHaveText("Synced");

  const otherContext = await browser.newContext();
  try {
    await otherContext.addInitScript(() => localStorage.setItem("monotes-welcome-dismissed", "true"));
    const other = await otherContext.newPage();
    await signIn(other, "sync", email);

    // A device that has never held the note lists it, with no search and no link.
    const homeList = other.getByRole("region", { name: "Your Notes", exact: true });
    await expect(homeList.getByRole("link", { name: "from the first device" })).toBeVisible();
    await other.getByRole("button", { name: "Search", exact: true }).click();
    const search = other.getByRole("dialog", { name: "Search notes", exact: true });
    await expect(search.getByRole("option", { name: "from the first device" })).toBeVisible();
    await other.keyboard.press("Escape");
    await expect(search).toBeHidden();
    await other.getByRole("list", { name: "Notes", exact: true }).getByRole("link", { name: "from the first device" }).click();
    await expect(other).toHaveURL(new RegExp(`/${id}$`));
    await expect(editor(other)).toContainText("from the first device");

    // An edit reaches the first device while its note is open, with its cursor left alone.
    await appendInVim(other, " and the second");
    await expect(editor(page)).toContainText("from the first device and the second", { timeout: 15_000 });
    await expect(syncStatus(other)).toHaveText("Synced", { timeout: 15_000 });

    // Offline, the first device edits while the second moves on: a conflict, with both texts kept.
    await page.context().setOffline(true);
    await appendInVim(page, " offline typing");
    await expect(syncStatus(page)).toHaveText("Waiting to upload");
    await appendInVim(other, " and more");
    await expect(syncStatus(other)).toHaveText("Syncing");
    await expect(syncStatus(other)).toHaveText("Synced", { timeout: 15_000 });
    await page.context().setOffline(false);
    await expect(page.getByRole("button", { name: "Review Kept text" })).toBeVisible({ timeout: 30_000 });
    await expect(editor(page)).toContainText("offline typing");
    await expect(syncStatus(page)).toHaveText("Synced", { timeout: 30_000 });
    await expect(editor(other)).toContainText("offline typing", { timeout: 15_000 });
    await page.getByRole("button", { name: "Review Kept text" }).click();
    await expect(page.getByRole("dialog")).toContainText("and more");
  } finally {
    await otherContext.close();
  }
});

test("on a phone, the offer to bring in notes written before signing in opens right after it", async ({ browser }, testInfo) => {
  const { viewport, userAgent, deviceScaleFactor, isMobile, hasTouch } = devices["iPhone 13"];
  const phone = await browser.newContext({ viewport, userAgent, deviceScaleFactor, isMobile, hasTouch });
  const page = await phone.newPage();
  try {
    const id = await createNote(page);
    await editor(page).fill("written before signing in");
    await waitForStoredContent(page, id, "written before signing in");

    await page.goto("/signin");
    await page.getByLabel("Test email").fill(`phone-${Date.now()}@example.test`);
    await page.getByRole("button", { name: "Test sign in" }).click();
    await expect(page).toHaveURL(/\/$/);

    const offer = page.getByRole("dialog", { name: "Bring in notes from this device?" });
    await expect(offer).toBeVisible();
    await expect(page.getByRole("dialog", { name: "Sidebar" })).toHaveCount(0);
    await capture(page, testInfo, "phone-offer-after-sign-in");
    await offer.getByRole("button", { name: "Bring in" }).click();
    await expect(offer).toHaveCount(0);
    await expect(page.getByRole("region", { name: "Your Notes", exact: true }).getByRole("link")).toHaveCount(1);
  } finally {
    await phone.close();
  }
});

test("a device deletes a Synced note it has never opened", async ({ page, browser }) => {
  const email = await signIn(page, "unopened");
  const id = await createNote(page);
  await editor(page).fill("delete me from elsewhere");
  await waitForStoredContent(page, id, "delete me from elsewhere");
  await noteAction(page, "Sync to cloud");
  await page.getByRole("dialog", { name: "Sync note to cloud" }).getByRole("button", { name: "Sync to cloud" }).click();
  await expect(syncStatus(page)).toHaveText("Synced");

  const otherContext = await browser.newContext();
  try {
    await otherContext.addInitScript(() => localStorage.setItem("monotes-welcome-dismissed", "true"));
    const other = await otherContext.newPage();
    await signIn(other, "unopened", email);
    const row = other.getByRole("list", { name: "Notes", exact: true }).getByRole("listitem").filter({ hasText: "delete me from elsewhere" });
    await row.hover();
    await row.getByRole("button", { name: "Options" }).click();
    await other.getByRole("menuitem", { name: "Delete" }).click();
    await other.getByRole("alertdialog").getByRole("button", { name: "Delete note" }).click();
    await expect(row).toHaveCount(0);
    await expect(other.getByRole("region", { name: "Your Notes", exact: true }).getByText("No notes yet.")).toBeVisible();

    // The first device keeps its copy, as Local only, under the existing rule.
    await expect(syncStatus(page)).toHaveText("Local only", { timeout: 15_000 });
    await expect(noteActionButton(page, "Sync to cloud")).toBeAttached();
    await expect(editor(page)).toContainText("delete me from elsewhere");
  } finally {
    await otherContext.close();
  }
});

/* The tab's session lapses, as when another tab signs out or a refresh fails: it keeps its owner but loses its token. */
async function lapseSession(page: Page) {
  await page.evaluate(() => {
    for (const key of Object.keys(localStorage).filter((name) => name.startsWith("__convexAuth"))) {
      localStorage.removeItem(key);
      window.dispatchEvent(new StorageEvent("storage", { key, newValue: null, storageArea: localStorage }));
    }
  });
  await expect(page.getByRole("button", { name: "Sign in", exact: true })).toBeVisible();
}

test("a lapsed session doesn't delete a Synced note on this device alone", async ({ page }, testInfo) => {
  await signIn(page, "lapsed");
  const id = await createNote(page);
  await editor(page).fill("Quarterly plan\nstill in the account");
  await waitForStoredContent(page, id, "Quarterly plan\nstill in the account");
  await noteAction(page, "Sync to cloud");
  await page.getByRole("dialog", { name: "Sync note to cloud" }).getByRole("button", { name: "Sync to cloud" }).click();
  await expect(syncStatus(page)).toHaveText("Synced");

  await lapseSession(page);
  const row = page.getByRole("list", { name: "Notes", exact: true }).getByRole("listitem").filter({ hasText: "Quarterly plan" });
  await row.hover();
  await row.getByRole("button", { name: "Options" }).click();
  await page.getByRole("menuitem", { name: "Delete" }).click();
  const confirmation = page.getByRole("alertdialog", { name: "Delete “Quarterly plan”?" });
  await expect(confirmation).toContainText("Monotes erases the cloud copy 30 days later.");
  await confirmation.getByRole("button", { name: "Delete note" }).click();

  await expect(confirmation.getByRole("alert")).toHaveText(
    "Your session has ended, so “Quarterly plan” wasn’t deleted. Sign in again to delete it from your account. Until then it stays on this device.",
  );
  await capture(page, testInfo, "delete-lapsed-session");
  await confirmation.getByRole("button", { name: "Cancel" }).click();
  await expect(row).toHaveCount(1);
  await expect.poll(async () => (await readStoredNote(page, id))?.cloudStatus).toBe("synced");
});

test("deleting a connected note names it and says agents lose access", async ({ page }, testInfo) => {
  await signIn(page, "connected-delete");
  const id = await createNote(page);
  await editor(page).fill("Agent plan\nsteps");
  await waitForStoredContent(page, id, "Agent plan\nsteps");
  await shareWithAgent(page);

  const row = page.getByRole("list", { name: "Notes", exact: true }).getByRole("listitem").filter({ hasText: "Agent plan" });
  await row.hover();
  await row.getByRole("button", { name: "Options" }).click();
  await page.getByRole("menuitem", { name: "Delete" }).click();
  const confirmation = page.getByRole("alertdialog", { name: "Delete “Agent plan”?" });
  await expect(confirmation).toContainText("agents lose access to it");
  await capture(page, testInfo, "delete-connected-dialog");
  await confirmation.getByRole("button", { name: "Delete note" }).click();
  await expect(confirmation).toBeHidden();
  await expect(row).toHaveCount(0);
  await expect.poll(() => readStoredNote(page, id)).toBeNull();
});

test("each owner has a separate space on a device", async ({ page }) => {
  const first = await signIn(page, "first");
  const id = await createNote(page);
  await editor(page).fill("only the first account");
  await waitForStoredContent(page, id, "only the first account");

  await page.getByRole("button", { name: "Sign out" }).click();
  // The open note can also offer Sign in once it leaves the owner's space, so check the sidebar's offer.
  await expect(page.getByText("Sign in to sync notes across devices", { exact: false })).toBeVisible();
  await page.goto(`/${id}`);
  await expect(page.getByText("Note not found")).toBeVisible();
  await expect(editor(page)).toHaveCount(0);

  await signIn(page, "second");
  await page.goto(`/${id}`);
  await expect(page.getByText("Note not found")).toBeVisible();
  await page.getByRole("button", { name: "Sign out" }).click();
  await expect(page.getByText("Sign in to sync notes across devices", { exact: false })).toBeVisible();

  await signIn(page, "first", first);
  await page.goto(`/${id}`);
  await expect(editor(page)).toContainText("only the first account");
});

test("connect an agent with one message: code accepted, read verified, then it edits", async ({ page, context, request, baseURL }, testInfo) => {
  await context.grantPermissions(["clipboard-read", "clipboard-write"], { origin: baseURL });
  await signIn(page, "pair");
  const id = await createNote(page);
  await editor(page).fill(START);
  await waitForStoredContent(page, id, START);
  const dialog = await allowAgents(page);
  await expect(dialog.getByRole("button", { name: /Codex/ })).toHaveAttribute("aria-pressed", "true");
  await expect(dialog.getByText("What may it do with")).toContainText("Release plan");
  await capture(page, testInfo, "pairing-choose");

  await dialog.getByRole("button", { name: "Create setup message" }).click();
  const { message, code } = await setupMessageCode(dialog);
  expect(message).toContain(`${baseURL}/${id}`);
  expect(message).toContain(`${baseURL}/agent-skill/SKILL.md`);
  await dialog.getByRole("button", { name: "Copy message" }).click();
  expect(await page.evaluate(() => navigator.clipboard.readText())).toBe(message);
  await expect(dialog.getByRole("status", { name: "Connection progress" })).toContainText("Waiting for Codex to use the code");
  await capture(page, testInfo, "pairing-waiting");

  // The agent runs the skill's connect command against the real app.
  const configDir = await mkdtemp(path.join(tmpdir(), "monotes-agent-"));
  try {
    // Fill the placeholders the way the skill says: single-quoted, apostrophes as '"'"'.
    const quote = (value: string) => `'${value.replaceAll("'", `'"'"'`)}'`;
    const connect = (await skillCommand("## Connect with a pairing code"))
      .replace("'ORIGIN'", quote(baseURL ?? ""))
      .replace("'CODE'", quote(code));
    const saved = await bash(connect, configDir);
    expect(saved).toContain("Saved Monotes access as");
    const [file] = await readdir(configDir);
    const { hostname, port } = new URL(baseURL ?? "");
    expect(file).toMatch(new RegExp(`^${hostname.replaceAll(".", "\\.")}-${port}-[a-z0-9]+\\.env$`));
    expect((await stat(path.join(configDir, file))).mode & 0o777).toBe(0o600);
    const accessFile = await readFile(path.join(configDir, file), "utf8");
    expect(saved).not.toContain(/MONOTES_AGENT_KEY=(\S+)/.exec(accessFile)?.[1] ?? "never");
    await expect(dialog.getByRole("status", { name: "Connection progress" })).toContainText("Code accepted at");
    await expect(dialog.getByRole("status", { name: "Connection progress" })).toContainText("Waiting for Codex to read");

    // Its first read, with the skill's read command, is what makes it connected.
    const read = (await skillCommand("2. **Read it.**"))
      .replace("~/.config/monotes/<file>", path.join(configDir, file))
      .replace("<id>", id);
    expect(await bash(read, configDir)).toContain('"content":"# Release plan');
    await expect(dialog.getByText("Codex is connected")).toBeVisible();
    await expect(dialog.getByText(/It can read and edit “Release plan”/)).toBeVisible();
    await capture(page, testInfo, "pairing-connected");

    await dialog.getByRole("region", { name: "Connect an agent" }).getByRole("button", { name: "Copy request" }).click();
    const request_ = await page.evaluate(() => navigator.clipboard.readText());
    expect(request_).toContain(`~/.config/monotes/${file}`);
    expect(request_).toContain(`${baseURL}/${id}`);
    expect(request_).not.toMatch(/mnp_|mna_/);

    const key = /MONOTES_AGENT_KEY=(\S+)/.exec(accessFile)?.[1] ?? "";
    const agent = agentApi(request, key);
    const current = await agent.read(id);
    const edit = await agent.edit(id, {
      version: current.json.note.version,
      requestId: `pair-edit-${Date.now()}`,
      edits: [{ type: "replace", old: "## Testing\nTBD", new: "## Testing\n- Written by the paired agent" }],
    });
    expect(edit.status).toBe(200);
    await expect(liveEditor(page)).toContainText("Written by the paired agent");
    // The code was used once and can't hand out access again.
    expect((await redeemCode(request, code)).status).toBe(404);
  } finally {
    await rm(configDir, { recursive: true, force: true });
  }
});

test("a resumed setup keeps its agent and access, and cancelling removes only its own connection", async ({ page, request }) => {
  await signIn(page, "resume");
  const id = await createNote(page);
  await editor(page).fill("# Plan\n");
  await waitForStoredContent(page, id, "# Plan\n");
  let dialog = await allowAgents(page);
  await dialog.getByRole("button", { name: /Claude Code/ }).click();
  await dialog.getByRole("radio", { name: /^Can read/ }).check();
  await dialog.getByRole("button", { name: "Create setup message" }).click();
  const first = await setupMessageCode(dialog);
  expect(first.message).toContain("so you can read it");

  await page.keyboard.press("Escape");
  await page.reload();
  await expect(liveEditor(page)).toBeVisible();
  await noteAction(page, "Open Agent access");
  dialog = page.getByRole("dialog", { name: "Agent access" });
  await expect(dialog.getByText("Paste this into")).toContainText("Claude Code");
  await dialog.getByRole("button", { name: "New code" }).click();
  await expect.poll(async () => (await setupMessageCode(dialog)).code).not.toBe(first.code);
  const second = await setupMessageCode(dialog);
  expect(second.message).toContain("so you can read it");
  expect((await redeemCode(request, first.code)).status).toBe(404);

  const { status, key } = await redeemCode(request, second.code);
  expect(status).toBe(200);
  const agent = agentApi(request, key);
  const read = await agent.read(id);
  expect(read.json.note.access).toBe("read");
  const denied = await agent.edit(id, { version: read.json.note.version, requestId: `resume-${Date.now()}`, edits: [{ type: "append", text: "x" }] });
  expect(denied.status).toBe(403);
  const row = dialog.getByRole("list", { name: "Agents with access to this note" });
  await expect(row).toContainText("Claude Code");
  await expect(dialog.getByRole("combobox", { name: "Access for Claude Code" })).toHaveValue("read");

  // A second setup whose code was used but which never read the note can be cancelled outright.
  await dialog.getByRole("button", { name: "Done" }).click();
  await dialog.getByRole("button", { name: "Connect another agent" }).click();
  await dialog.getByRole("button", { name: /Codex/ }).click();
  await dialog.getByRole("button", { name: "Create setup message" }).click();
  const third = await setupMessageCode(dialog);
  const lost = await redeemCode(request, third.code);
  expect(lost.status).toBe(200);
  await expect(dialog.getByRole("status", { name: "Connection progress" })).toContainText("Code accepted at");
  await dialog.getByRole("button", { name: "Cancel setup" }).click();
  await expect(dialog.getByRole("button", { name: "Create setup message" })).toBeVisible();
  expect((await agentApi(request, lost.key).read(id)).status).toBe(401);
  expect((await agent.read(id)).status).toBe(200);
});

test("an agent that first reads another connected note can leave the setup without losing access", async ({ page, request }) => {
  await signIn(page, "elsewhere");
  const alpha = await createNote(page);
  await editor(page).fill("# Alpha\n");
  await waitForStoredContent(page, alpha, "# Alpha\n");
  let dialog = await allowAgents(page);
  await dialog.getByRole("button", { name: "Create setup message" }).click();
  const { code } = await setupMessageCode(dialog);
  const { status, key } = await redeemCode(request, code);
  expect(status).toBe(200);
  await page.keyboard.press("Escape");

  // Share a second note with the same agent, which reads that note first.
  const beta = await createNote(page);
  await editor(page).fill("# Beta\n");
  await waitForStoredContent(page, beta, "# Beta\n");
  await noteAction(page, "Open Agent access");
  await page.getByRole("dialog", { name: "Agent access" }).getByRole("button", { name: "Allow agents on this note" }).click();
  await expect(liveEditor(page)).toBeVisible();
  dialog = page.getByRole("dialog", { name: "Agent access" });
  await dialog.getByRole("list", { name: "Your other agents" }).getByRole("combobox", { name: "Access for Codex" }).selectOption("read");
  await expect(dialog.getByRole("list", { name: "Agents with access to this note" })).toContainText("Codex");
  const agent = agentApi(request, key);
  expect((await agent.read(beta)).status).toBe(200);
  await page.keyboard.press("Escape");

  // Back on the first note, the setup says what is true and can be left.
  await page.goto(`/${alpha}`);
  await expect(liveEditor(page)).toBeVisible();
  await noteAction(page, "Open Agent access");
  dialog = page.getByRole("dialog", { name: "Agent access" });
  await expect(dialog.getByText("Codex already works with Monotes")).toBeVisible();
  await expect(dialog.getByText("isn’t confirmed")).toBeVisible();
  await dialog.getByRole("region", { name: "Connect an agent" }).getByRole("button", { name: "Done" }).click();
  await expect(dialog.getByRole("button", { name: "Connect another agent" })).toBeVisible();

  await page.reload();
  await expect(liveEditor(page)).toBeVisible();
  await noteAction(page, "Open Agent access");
  dialog = page.getByRole("dialog", { name: "Agent access" });
  await expect(dialog.getByRole("button", { name: "Connect another agent" })).toBeVisible();
  await expect(dialog.getByText("Connected · hasn’t read this note yet")).toBeVisible();
  expect((await agent.read(beta)).status).toBe(200);
  expect((await agent.read(alpha)).status).toBe(200);
});

test("the agent setup fits a phone screen", async ({ page }, testInfo) => {
  await signIn(page, "narrow");
  await page.setViewportSize({ width: 390, height: 844 });
  const id = await createNote(page);
  await editor(page).fill("# Phone note\n");
  await waitForStoredContent(page, id, "# Phone note\n");
  const dialog = await allowAgents(page);
  const noHorizontalOverflow = () =>
    page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth);
  expect(await noHorizontalOverflow()).toBe(true);
  const create = dialog.getByRole("button", { name: "Create setup message" });
  await create.scrollIntoViewIfNeeded();
  await expect(create).toBeInViewport();
  await create.click();
  const copy = dialog.getByRole("button", { name: "Copy message" });
  await copy.scrollIntoViewIfNeeded();
  await expect(copy).toBeInViewport();
  await expect(dialog.getByRole("button", { name: "Cancel" })).toBeVisible();
  expect(await noHorizontalOverflow()).toBe(true);
  const message = dialog.getByLabel("Setup message");
  expect(await message.evaluate((element) => element.scrollWidth <= element.clientWidth + 1)).toBe(true);
  await capture(page, testInfo, "pairing-phone-waiting");
});


test("stop live editing keeps typing, refuses late agent edits and turns the note Synced on every device", async ({ page, browser, request }, testInfo) => {
  const email = await signIn(page, "disconnect");
  const id = await createNote(page);
  await editor(page).fill("# Disconnect\n\nfirst line\n");
  await waitForStoredContent(page, id, "# Disconnect\n\nfirst line\n");
  const token = await shareWithAgent(page);
  const agent = agentApi(request, token);
  const read = await agent.read(id);
  expect(read.status).toBe(200);

  const otherContext = await browser.newContext();
  try {
    await otherContext.addInitScript(() => localStorage.setItem("monotes-welcome-dismissed", "true"));
    const other = await otherContext.newPage();
    await signIn(other, "disconnect", email);
    await other.goto(`/${id}`);
    await expect(liveEditor(other)).toContainText("first line");

    await appendInVim(page, " typed before stopping");
    await noteAction(page, "Open Agent access");
    const access = page.getByRole("dialog", { name: "Agent access" });
    await access.getByRole("button", { name: "Stop live editing" }).click();
    const confirm = page.getByRole("alertdialog", { name: "Stop live editing?" });
    await expect(confirm).toContainText("Agents lose access to this note at once");
    await capture(page, testInfo, "stop-live-editing-dialog-1280");
    await page.setViewportSize({ width: 390, height: 844 });
    await capture(page, testInfo, "stop-live-editing-dialog-390");
    await page.setViewportSize({ width: 1280, height: 900 });
    await confirm.getByRole("button", { name: "Stop live editing" }).click();

    // The ordinary editor takes over with the typing, and the note is Synced.
    await expect(liveEditor(page)).toHaveCount(0);
    await expect(editor(page)).toContainText("first line typed before stopping");
    await expect(syncStatus(page)).toHaveText("Synced");
    await expect(sharingStatus(page)).toHaveCount(0);
    await capture(page, testInfo, "stop-live-editing-done-1280");

    // A late agent edit, made with a version read while connected, is refused.
    const late = await agent.edit(id, {
      version: read.json.note.version,
      requestId: `late-${Date.now()}`,
      edits: [{ type: "append", text: "\nagent was here" }],
    });
    expect(late.status).toBe(404);
    expect((await agent.read(id)).status).toBe(404);

    // The other device switches to the ordinary editor and keeps the text.
    await expect(other.getByText("Live editing was stopped on another device")).toBeVisible({ timeout: 15_000 });
    await expect(liveEditor(other)).toHaveCount(0);
    await expect(editor(other)).toContainText("first line typed before stopping");
    await expect(syncStatus(other)).toHaveText("Synced");
    await capture(other, testInfo, "stop-live-editing-other-device-1280");

    // Ordinary sync carries later typing, and nothing brings the agent back.
    await appendInVim(page, " and after");
    await other.reload();
    await expect(editor(other)).toContainText("typed before stopping and after", { timeout: 15_000 });
    await expect(liveEditor(other)).toHaveCount(0);
    expect((await readStoredNote(page, id))?.cloudStatus).toBe("synced");
  } finally {
    await otherContext.close();
  }
});

test("stop syncing keeps the note here as Local only, and another device keeps its copy as Local only", async ({ page, browser }, testInfo) => {
  const email = await signIn(page, "stop");
  const id = await createNote(page);
  await editor(page).fill("# Stop syncing\n\nkept on both devices");
  await waitForStoredContent(page, id, "# Stop syncing\n\nkept on both devices");
  await noteAction(page, "Sync to cloud");
  await page.getByRole("dialog", { name: "Sync note to cloud" }).getByRole("button", { name: "Sync to cloud" }).click();
  await expect(syncStatus(page)).toHaveText("Synced");

  const otherContext = await browser.newContext();
  try {
    await otherContext.addInitScript(() => localStorage.setItem("monotes-welcome-dismissed", "true"));
    const other = await otherContext.newPage();
    await signIn(other, "stop", email);
    await other.goto(`/${id}`);
    await expect(editor(other)).toContainText("kept on both devices");
    await expect(syncStatus(other)).toHaveText("Synced");

    await noteAction(page, "Stop syncing");
    const dialog = page.getByRole("alertdialog", { name: "Stop syncing this note?" });
    await expect(dialog).toContainText("stays on this device as Local only");
    await capture(page, testInfo, "stop-syncing-dialog-1280");
    await page.setViewportSize({ width: 390, height: 844 });
    await capture(page, testInfo, "stop-syncing-dialog-390");
    await page.setViewportSize({ width: 1280, height: 900 });
    await dialog.getByRole("button", { name: "Stop syncing" }).click();
    await expect(dialog).toBeHidden();
    await expect(syncStatus(page)).toHaveText("Local only");
    await expect(noteActionButton(page, "Sync to cloud")).toBeAttached();
    await expect(editor(page)).toContainText("kept on both devices");
    await capture(page, testInfo, "stop-syncing-done-1280");

    // The other device sees the cloud copy go and keeps its own, with a notice.
    await expect(other.getByText("This device keeps its copy as Local only.", { exact: false })).toBeVisible({ timeout: 15_000 });
    await expect(syncStatus(other)).toHaveText("Local only");
    await expect(noteActionButton(other, "Sync to cloud")).toBeAttached();
    await expect(editor(other)).toContainText("kept on both devices");
    await capture(other, testInfo, "stop-syncing-other-device-1280");

    // Typing on either device stays there; nothing brings the cloud copy back.
    await appendInVim(page, " and more here");
    await expect.poll(async () => (await readStoredNote(page, id))?.content).toContain("and more here");
    expect((await readStoredNote(page, id))?.cloudStatus).toBe("local");
    await page.reload();
    await expect(editor(page)).toContainText("and more here");
    await expect(syncStatus(page)).toHaveText("Local only");
    await expect(noteActionButton(page, "Sync to cloud")).toBeAttached();
  } finally {
    await otherContext.close();
  }
});

test("signing in from a note's Agent access returns to that note", async ({ page }) => {
  const id = await createNote(page);
  // An empty note is discarded on leaving it, so give it text first.
  await editor(page).fill("Return plan");
  await waitForStoredContent(page, id, "Return plan");
  await noteAction(page, "Open Agent access");
  await page.getByRole("dialog", { name: "Agent access" }).getByRole("button", { name: "Sign in" }).click();
  await expect(page).toHaveURL(`/signin?redirectTo=%2F${id}`);
  await page.getByLabel("Test email").fill(`return-${Date.now()}@example.test`);
  await page.getByRole("button", { name: "Test sign in" }).click();
  await expect(page).toHaveURL(`/${id}`);
  // The note was written before signing in, so the account offers to take it.
  await page.getByRole("dialog", { name: "Bring in notes from this device?" }).getByRole("button", { name: "Bring in" }).click();
  await expect(editor(page)).toBeVisible();
  await noteAction(page, "Open Agent access");
  await expect(page.getByRole("dialog", { name: "Agent access" }).getByRole("button", { name: "Allow agents on this note" })).toBeVisible();

  // Once signed in, the sign-in page forwards to a safe path and nowhere else.
  // Next.js names 127.0.0.1 "localhost" in its redirects, so compare paths.
  const landsOn = async (redirectTo: string) => {
    const response = await page.request.get(`/signin?redirectTo=${encodeURIComponent(redirectTo)}`, { maxRedirects: 0 });
    expect(response.status()).toBe(307);
    // The Location header may be relative; resolve it against this page.
    const location = new URL(response.headers().location, page.url());
    expect(location.hostname).toMatch(/^(localhost|127\.0\.0\.1)$/);
    return location.pathname + location.search;
  };
  expect(await landsOn(`/${id}`)).toBe(`/${id}`);
  for (const unsafe of ["https://evil.example/", "//evil.example/", "/\\evil.example", "/.//evil.example"]) {
    expect(await landsOn(unsafe)).toBe("/");
  }
});

test("a deleted Synced note comes back with Undo, and from the account's Trash", async ({ page }, testInfo) => {
  await signIn(page, "trash");
  const id = await createNote(page);
  await editor(page).fill("Garden plan\ntomatoes");
  await waitForStoredContent(page, id, "Garden plan\ntomatoes");
  await noteAction(page, "Sync to cloud");
  await page.getByRole("dialog", { name: "Sync note to cloud" }).getByRole("button", { name: "Sync to cloud" }).click();
  await expect(syncStatus(page)).toHaveText("Synced");

  const notes = page.getByRole("list", { name: "Notes", exact: true }).getByRole("listitem");
  const deleteIt = async () => {
    const row = notes.filter({ hasText: "Garden plan" });
    await row.hover();
    await row.getByRole("button", { name: "Options" }).click();
    await page.getByRole("menuitem", { name: "Delete" }).click();
    await page.getByRole("alertdialog", { name: "Delete “Garden plan”?" }).getByRole("button", { name: "Delete note" }).click();
    await expect(notes.filter({ hasText: "Garden plan" })).toHaveCount(0);
  };

  await deleteIt();
  await page.getByRole("button", { name: "Undo", exact: true }).click();
  await expect(page.getByText("Restored “Garden plan”.")).toBeVisible();
  await expect(notes.filter({ hasText: "Garden plan" })).toHaveCount(1);

  await deleteIt();
  await page.getByRole("button", { name: "Trash", exact: true }).click();
  const trashed = page.getByRole("list", { name: "Deleted notes" }).getByRole("listitem");
  await expect(trashed).toHaveCount(1);
  await expect(trashed.first()).toContainText("Garden plan");
  await expect(trashed.first()).toContainText("Synced");
  await capture(page, testInfo, "trash-synced-note");
  await trashed.first().getByRole("button", { name: "Restore" }).click();
  await expect(page.getByText("Trash is empty")).toBeVisible();
  await notes.filter({ hasText: "Garden plan" }).click();
  await expect(editor(page)).toContainText("tomatoes");
});

test("deleting a connected note that another device erased keeps this device's copy in its Trash", async ({ page, browser }, testInfo) => {
  const email = await signIn(page, "erased-elsewhere");
  const id = await createNote(page);
  await editor(page).fill("Launch checklist\nonly on this device now");
  await waitForStoredContent(page, id, "Launch checklist\nonly on this device now");
  await allowAgents(page);
  await page.keyboard.press("Escape");
  await page.goto("/");

  // Another device deletes the note, then erases it from the account's Trash.
  const otherContext = await browser.newContext();
  try {
    await otherContext.addInitScript(() => localStorage.setItem("monotes-welcome-dismissed", "true"));
    const other = await otherContext.newPage();
    await signIn(other, "erased-elsewhere", email);
    const otherRow = other.getByRole("list", { name: "Notes", exact: true }).getByRole("listitem").filter({ hasText: "Launch checklist" });
    await otherRow.hover();
    await otherRow.getByRole("button", { name: "Options" }).click();
    await other.getByRole("menuitem", { name: "Delete" }).click();
    await other.getByRole("alertdialog").getByRole("button", { name: "Delete note" }).click();
    await expect(otherRow).toHaveCount(0);
    await other.getByRole("button", { name: "Trash", exact: true }).click();
    const erased = other.getByRole("list", { name: "Deleted notes" }).getByRole("listitem").filter({ hasText: "Launch checklist" });
    await erased.getByRole("button", { name: "Delete forever" }).click();
    await other.getByRole("alertdialog").getByRole("button", { name: "Delete forever" }).click();
    await expect(other.getByText("Trash is empty")).toBeVisible();
  } finally {
    await otherContext.close();
  }

  // This device's copy is now the only one: deleting it here puts it in this device's Trash.
  const notes = page.getByRole("list", { name: "Notes", exact: true }).getByRole("listitem");
  const row = notes.filter({ hasText: "Launch checklist" });
  await row.hover();
  await row.getByRole("button", { name: "Options" }).click();
  await page.getByRole("menuitem", { name: "Delete" }).click();
  await page.getByRole("alertdialog", { name: "Delete “Launch checklist”?" }).getByRole("button", { name: "Delete note" }).click();
  await expect(
    page.getByText("Moved “Launch checklist” to this device’s Trash. Its copy in your account was already deleted."),
  ).toBeVisible();
  await capture(page, testInfo, "delete-erased-elsewhere-toast");
  await expect(row).toHaveCount(0);

  await page.getByRole("button", { name: "Trash", exact: true }).click();
  const trashed = page.getByRole("list", { name: "Deleted notes" }).getByRole("listitem");
  await expect(trashed).toHaveCount(1);
  await expect(trashed.first()).toContainText("Launch checklist");
  await expect(trashed.first()).toContainText("Local only");
  await capture(page, testInfo, "trash-erased-elsewhere");
  await trashed.first().getByRole("button", { name: "Restore" }).click();
  await expect(page.getByText("Trash is empty")).toBeVisible();
  await notes.filter({ hasText: "Launch checklist" }).click();
  await expect(editor(page)).toContainText("only on this device now");
  await expect(syncStatus(page)).toHaveText("Local only");
});

/* Another device signs in, deletes the note from its list, and with `erase` also erases it from the account's Trash. */
async function deleteOnAnotherDevice(browser: Browser, email: string, title: string, erase: boolean) {
  const otherContext = await browser.newContext();
  try {
    await otherContext.addInitScript(() => localStorage.setItem("monotes-welcome-dismissed", "true"));
    const other = await otherContext.newPage();
    await signIn(other, "deleted-elsewhere", email);
    const otherRow = other.getByRole("list", { name: "Notes", exact: true }).getByRole("listitem").filter({ hasText: title });
    await otherRow.hover();
    await otherRow.getByRole("button", { name: "Options" }).click();
    await other.getByRole("menuitem", { name: "Delete" }).click();
    await other.getByRole("alertdialog").getByRole("button", { name: "Delete note" }).click();
    await expect(otherRow).toHaveCount(0);
    if (!erase) return;
    await other.getByRole("button", { name: "Trash", exact: true }).click();
    const erased = other.getByRole("list", { name: "Deleted notes" }).getByRole("listitem").filter({ hasText: title });
    await erased.getByRole("button", { name: "Delete forever" }).click();
    await other.getByRole("alertdialog").getByRole("button", { name: "Delete forever" }).click();
    await expect(other.getByText("Trash is empty")).toBeVisible();
  } finally {
    await otherContext.close();
  }
}

/* Open a new connected note on this device and keep it open. */
async function openConnectedNote(page: Page, label: string, text: string) {
  const email = await signIn(page, label);
  const id = await createNote(page);
  await editor(page).fill(text);
  await waitForStoredContent(page, id, text);
  await allowAgents(page);
  await page.keyboard.press("Escape");
  await expect(sharingStatus(page)).toHaveText("Live");
  return email;
}

test("removing an open connected note that another device erased keeps this device's copy in its Trash", async ({ page, browser }, testInfo) => {
  const email = await openConnectedNote(page, "removed-erased", "Field notes\nonly on this device now");
  await deleteOnAnotherDevice(browser, email, "Field notes", true);

  // The open note learns it was deleted. This device's copy is now the only one.
  const notice = page.getByRole("alert").filter({ hasText: "Note deleted" });
  await expect(notice).toBeVisible({ timeout: 15_000 });
  await notice.getByRole("button", { name: "Remove from this device" }).click();
  await expect(
    page.getByText("Moved “Field notes” to this device’s Trash. Its copy in your account was already deleted."),
  ).toBeVisible();
  await capture(page, testInfo, "remove-erased-elsewhere-toast");
  await expect(page).toHaveURL(/\/$/);
  const notes = page.getByRole("list", { name: "Notes", exact: true }).getByRole("listitem");
  await expect(notes.filter({ hasText: "Field notes" })).toHaveCount(0);

  await page.getByRole("button", { name: "Trash", exact: true }).click();
  const trashed = page.getByRole("list", { name: "Deleted notes" }).getByRole("listitem");
  await expect(trashed).toHaveCount(1);
  await expect(trashed.first()).toContainText("Field notes");
  await expect(trashed.first()).toContainText("Local only");
  await trashed.first().getByRole("button", { name: "Restore" }).click();
  await expect(page.getByText("Trash is empty")).toBeVisible();
  await notes.filter({ hasText: "Field notes" }).click();
  await expect(editor(page)).toContainText("only on this device now");
  await expect(syncStatus(page)).toHaveText("Local only");
});

test("removing an open connected note that another device deleted leaves it restorable from the account's Trash", async ({ page, browser }) => {
  const email = await openConnectedNote(page, "removed-trashed", "Reading list\nstill in the account");
  await deleteOnAnotherDevice(browser, email, "Reading list", false);

  const notice = page.getByRole("alert").filter({ hasText: "Note deleted" });
  await expect(notice).toBeVisible({ timeout: 15_000 });
  await notice.getByRole("button", { name: "Remove from this device" }).click();
  await expect(page).toHaveURL(/\/$/);
  const notes = page.getByRole("list", { name: "Notes", exact: true }).getByRole("listitem");
  await expect(notes.filter({ hasText: "Reading list" })).toHaveCount(0);

  // The account's Trash holds it, so this device's Trash doesn't list it a second time.
  await page.getByRole("button", { name: "Trash", exact: true }).click();
  const trashed = page.getByRole("list", { name: "Deleted notes" }).getByRole("listitem");
  await expect(trashed).toHaveCount(1);
  await expect(trashed.first()).toContainText("Reading list");
  await expect(trashed.first()).toContainText("Connected");
  await trashed.first().getByRole("button", { name: "Restore" }).click();
  await expect(page.getByText("Trash is empty")).toBeVisible();
  await notes.filter({ hasText: "Reading list" }).click();
  await expect(liveEditor(page)).toContainText("still in the account");
});

/* Type at the end of the open connected note while offline, so the account never receives it. */
async function typeUnsent(page: Page, context: BrowserContext, text: string) {
  await context.setOffline(true);
  await liveEditor(page).click();
  await page.keyboard.press("Escape");
  await page.keyboard.press("G");
  await page.keyboard.press("A");
  await page.keyboard.type(text, { delay: 20 });
  await page.keyboard.press("Escape");
  await expect(sharingStatus(page)).toHaveText("Offline · saved on this device");
}

/* Back online, the open note learns another device deleted it and keeps what it hadn't sent as Kept text. */
async function learnDeletedWithKeptText(page: Page, context: BrowserContext) {
  await context.setOffline(false);
  const notice = page.getByRole("alert").filter({ hasText: "Note deleted" });
  await expect(notice).toBeVisible({ timeout: 15_000 });
  await expect(page.getByText("Monotes kept some text")).toBeVisible();
  return notice;
}

test("removing an open connected note in the account's Trash keeps this device's Kept text, which comes back with the note", async ({ page, context, browser }, testInfo) => {
  const email = await openConnectedNote(page, "removed-kept", "Trip plan\nsent to the account");
  await typeUnsent(page, context, " and typed offline");
  await deleteOnAnotherDevice(browser, email, "Trip plan", false);
  const notice = await learnDeletedWithKeptText(page, context);

  await notice.getByRole("button", { name: "Remove from this device" }).click();
  await expect(page.getByText("Moved this device’s copy of “Trip plan” to Trash, with its Kept text.")).toBeVisible();
  await capture(page, testInfo, "remove-kept-text-toast");
  await expect(page).toHaveURL(/\/$/);

  // The account's Trash holds the note; this device's Trash holds its copy, with the Kept text the account lacks.
  await page.getByRole("button", { name: "Trash", exact: true }).click();
  const trashed = page.getByRole("list", { name: "Deleted notes" }).getByRole("listitem");
  await expect(trashed).toHaveCount(2);
  const inAccount = trashed.filter({ hasText: "Connected" });
  const deviceCopy = trashed.filter({ hasText: "This device’s copy, with its Kept text" });
  await expect(inAccount).toContainText("Trip plan");
  await expect(deviceCopy).toContainText("Trip plan");
  await expect(deviceCopy).toContainText("Local only");
  await capture(page, testInfo, "trash-note-and-device-copy");

  // Restoring the account's note brings this device's Kept text back with it.
  await inAccount.getByRole("button", { name: "Restore" }).click();
  await expect(page.getByText("This device’s Kept text came back with it.")).toBeVisible();
  await expect(page.getByText("Trash is empty")).toBeVisible();
  await page.getByRole("list", { name: "Notes", exact: true }).getByRole("listitem").filter({ hasText: "Trip plan" }).click();
  await expect(liveEditor(page)).toContainText("sent to the account");
  await page.getByRole("button", { name: "Review Kept text" }).click();
  await expect(page.getByRole("dialog", { name: "Kept text", exact: true })).toContainText("sent to the account and typed offline");
});

test("deleting a connected note in the account's Trash keeps this device's copy with its Kept text, restorable on its own", async ({ page, context, browser }, testInfo) => {
  const email = await openConnectedNote(page, "deleted-kept", "Packing list\nsent to the account");
  await typeUnsent(page, context, " and typed offline");
  await deleteOnAnotherDevice(browser, email, "Packing list", false);
  await learnDeletedWithKeptText(page, context);

  const notes = page.getByRole("list", { name: "Notes", exact: true }).getByRole("listitem");
  const row = notes.filter({ hasText: "Packing list" });
  await row.hover();
  await row.getByRole("button", { name: "Options" }).click();
  await page.getByRole("menuitem", { name: "Delete" }).click();
  await page.getByRole("alertdialog", { name: "Delete “Packing list”?" }).getByRole("button", { name: "Delete note" }).click();
  await expect(page.getByText("Moved “Packing list” to Trash. This device’s copy is there too, with its Kept text.")).toBeVisible();
  await capture(page, testInfo, "delete-kept-text-toast");
  await expect(row).toHaveCount(0);

  // This device's copy comes back as a Local only note of its own; the account's note stays in its Trash.
  await page.getByRole("button", { name: "Trash", exact: true }).click();
  const trashed = page.getByRole("list", { name: "Deleted notes" }).getByRole("listitem");
  await expect(trashed).toHaveCount(2);
  await trashed.filter({ hasText: "This device’s copy, with its Kept text" }).getByRole("button", { name: "Restore" }).click();
  await expect(page.getByText("Restored this device’s copy of “Packing list” as a Local only note.")).toBeVisible();
  await expect(trashed).toHaveCount(1);
  await expect(trashed.first()).toContainText("Connected");
  await notes.filter({ hasText: "Packing list" }).click();
  await expect(editor(page)).toContainText("sent to the account");
  await expect(syncStatus(page)).toHaveText("Local only");
  await page.getByRole("button", { name: "Review Kept text" }).click();
  await expect(page.getByRole("dialog", { name: "Kept text", exact: true })).toContainText("sent to the account and typed offline");
});

test("deleting the account signs out, keeps this device's notes as Local only, and signing in again starts empty", async ({ page }, testInfo) => {
  const email = await signIn(page, "leaving");
  const id = await createNote(page);
  await editor(page).fill("Leaving plan\nexport first");
  await waitForStoredContent(page, id, "Leaving plan\nexport first");
  await noteAction(page, "Sync to cloud");
  await page.getByRole("dialog", { name: "Sync note to cloud" }).getByRole("button", { name: "Sync to cloud" }).click();
  await expect(syncStatus(page)).toHaveText("Synced");

  await page.getByRole("button", { name: "settings" }).click();
  await page.getByRole("tab", { name: "Account" }).click();
  await expect(page.getByText("Export your notes first from")).toBeVisible();
  await capture(page, testInfo, "account-settings");
  await page.getByRole("button", { name: "Delete my account" }).click();
  const confirmation = page.getByRole("alertdialog", { name: "Delete your account?" });
  const action = confirmation.getByRole("button", { name: "Delete my account" });
  await expect(action).toBeDisabled();
  await confirmation.getByRole("textbox").fill(email);
  // Not full page: resizing the window would swap the Settings dialog for its sheet and close this one.
  await page.screenshot({ path: testInfo.outputPath("account-delete-dialog.png") });
  await action.click();

  await expect(page.getByText("Your account is being deleted. This device keeps its notes as Local only.")).toBeVisible();
  await expect(page.getByRole("button", { name: "Sign in", exact: true })).toBeVisible();
  // Listed while signed out, so it now belongs to the Local user.
  await expect.poll(async () => (await readStoredNote(page, id))?.cloudStatus).toBe("local");
  await expect(page.getByRole("list", { name: "Notes", exact: true }).getByRole("listitem").filter({ hasText: "Leaving plan" })).toHaveCount(1);

  // The same email makes a new, empty account, which offers to bring in the note this device kept.
  await page.goto("/signin");
  await page.getByLabel("Test email").fill(email);
  await page.getByRole("button", { name: "Test sign in" }).click();
  const offer = page.getByRole("dialog", { name: "Bring in notes from this device?" });
  await expect(offer).toContainText("1 note written on this device");
  await offer.getByRole("button", { name: "Not now" }).click();
  await expect(page.getByText("No notes")).toBeVisible();
  await page.goto("/trash");
  await expect(page.getByText("Trash is empty")).toBeVisible();
});
