/*
 * How fast Monotes opens and how light it stays, against a production server (`next build && next start`).
 *
 *   MONOTES_BENCH_URL=http://127.0.0.1:3607 MONOTES_BENCH_LABEL=before bun scripts/bench-quick-open.ts
 *
 * One run measures, in this order and each in a fresh browser context:
 * - JS per route: script bytes (gzip as served, and decoded) a first visit downloads before the page settles.
 * - Time to an editable note on /new: navigation start to a focused, contenteditable editor on the note's page.
 *   Cold is a fresh context (empty HTTP cache, no service worker). Warm is the same context's next visit, with
 *   the HTTP cache and service worker in place. Both unthrottled and with 4x CPU throttling.
 * - Typing in a 300-line note: keydown to the next animation frame, Event Timing durations of 16 ms or more,
 *   long tasks and React commits while typing 120 characters at 30 ms apart. The stored note is checked.
 * - Memory after opening 50 notes one after another from the sidebar: JS heap after a forced GC, DOM nodes and
 *   listeners.
 * - Service worker: time until it controls the page, what it caches, and an offline start of /new.
 *
 * Results append to MONOTES_BENCH_OUT (one JSON line per run), so alternate builds can share a file.
 */
import { chromium, expect, type Browser, type Page } from "@playwright/test";
import { appendFile, writeFile } from "node:fs/promises";

const baseURL = process.env.MONOTES_BENCH_URL ?? "http://127.0.0.1:3607";
const label = process.env.MONOTES_BENCH_LABEL ?? "run";
const out = process.env.MONOTES_BENCH_OUT ?? "/tmp/monotes-bench.jsonl";
const only = process.env.MONOTES_BENCH_ONLY?.split(",");

const editor = (page: Page) => page.locator('.cm-content[contenteditable="true"]');

type Probe = {
  editableAt: number | null;
  focusedAt: number | null;
  typing: boolean;
  keydownToFrame: number[];
  eventDurations: number[];
  longTasks: number[];
  commits: number;
};
declare global {
  interface Window {
    monotesBench: Probe;
  }
}

async function newContext(browser: Browser, { returning = true } = {}) {
  const context = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  if (returning) await context.addCookies([{ name: "monotes-returning", value: "1", url: baseURL }]);
  await context.addInitScript(() => {
    localStorage.setItem("monotes-welcome-dismissed", "true");
    const probe: Probe = (window.monotesBench = {
      editableAt: null,
      focusedAt: null,
      typing: false,
      keydownToFrame: [],
      eventDurations: [],
      longTasks: [],
      commits: 0,
    });
    // React calls the devtools hook on every commit, in production builds too.
    const hook = {
      supportsFiber: true,
      renderers: new Map(),
      inject: () => 1,
      onCommitFiberRoot: () => {
        if (probe.typing) probe.commits++;
      },
      onCommitFiberUnmount: () => {},
      onPostCommitFiberRoot: () => {},
      checkDCE: () => {},
    };
    Object.defineProperty(window, "__REACT_DEVTOOLS_GLOBAL_HOOK__", { value: hook, configurable: true });
    const check = () => {
      const content = document.querySelector('.cm-content[contenteditable="true"]');
      if (!content || !/^\/[0-9A-Za-z]{10}$/.test(location.pathname)) return;
      probe.editableAt ??= performance.now();
      if (content.contains(document.activeElement)) probe.focusedAt ??= performance.now();
      if (probe.focusedAt !== null) observer.disconnect();
    };
    const observer = new MutationObserver(check);
    observer.observe(document, { subtree: true, childList: true, attributes: true });
    document.addEventListener("focusin", check, true);
    document.addEventListener(
      "keydown",
      (event) => {
        if (!probe.typing) return;
        const start = event.timeStamp;
        requestAnimationFrame(() => probe.keydownToFrame.push(performance.now() - start));
      },
      true,
    );
    new PerformanceObserver((list) => {
      if (probe.typing) probe.longTasks.push(...list.getEntries().map((entry) => entry.duration));
    }).observe({ type: "longtask" });
    new PerformanceObserver((list) => {
      if (probe.typing) probe.eventDurations.push(...list.getEntries().map((entry) => entry.duration));
    }).observe({ type: "event", durationThreshold: 16 } as PerformanceObserverInit);
  });
  return context;
}

async function throttle(page: Page, rate: number) {
  const cdp = await page.context().newCDPSession(page);
  await cdp.send("Emulation.setCPUThrottlingRate", { rate });
  return cdp;
}

/*
 * Script bytes a first visit to a route downloads: before it is ready (the load event, or on a note the moment its
 * editor is editable), and in all once the network has been quiet for a second, which includes code loaded when idle.
 */
async function routeJs(browser: Browser, route: string, returning: boolean) {
  const context = await newContext(browser, { returning });
  const page = await context.newPage();
  await page.goto(baseURL + route, { waitUntil: "load" });
  await page.waitForLoadState("networkidle");
  await page.waitForTimeout(1000);
  const { sizes, ready } = await page.evaluate(() => {
    const navigation = performance.getEntriesByType("navigation")[0] as PerformanceNavigationTiming;
    return {
      ready: window.monotesBench.editableAt ?? navigation.loadEventEnd,
      sizes: (performance.getEntriesByType("resource") as PerformanceResourceTiming[])
        .filter((entry) => new URL(entry.name).pathname.endsWith(".js"))
        .map((entry) => ({ start: entry.startTime, encoded: entry.encodedBodySize, decoded: entry.decodedBodySize })),
    };
  });
  const finalPath = new URL(page.url()).pathname;
  await context.close();
  const kb = (bytes: number) => Math.round(bytes / 102.4) / 10;
  const before = sizes.filter((s) => s.start < ready);
  return {
    route,
    finalPath,
    readyFiles: before.length,
    readyGzipKB: kb(before.reduce((sum, s) => sum + s.encoded, 0)),
    readyRawKB: kb(before.reduce((sum, s) => sum + s.decoded, 0)),
    files: sizes.length,
    gzipKB: kb(sizes.reduce((sum, s) => sum + s.encoded, 0)),
    rawKB: kb(sizes.reduce((sum, s) => sum + s.decoded, 0)),
  };
}

async function openNew(page: Page) {
  await page.goto(baseURL + "/new", { waitUntil: "commit" });
  await expect(editor(page)).toBeFocused({ timeout: 20_000 });
  await page.waitForFunction(() => window.monotesBench.focusedAt !== null);
  return page.evaluate(() => {
    const paint = performance.getEntriesByName("first-contentful-paint")[0];
    return {
      editable: Math.round(window.monotesBench.editableAt!),
      focused: Math.round(window.monotesBench.focusedAt!),
      fcp: paint ? Math.round(paint.startTime) : null,
    };
  });
}

async function controlled(page: Page) {
  await page.evaluate(() => navigator.serviceWorker.ready);
  await page.waitForFunction(() => Boolean(navigator.serviceWorker.controller), null, { timeout: 20_000 });
}

/*
 * Cold and warm opens of /new at one CPU throttling rate. With `slowNetwork`, the cold open also runs on a 10 Mbps
 * line with 40 ms of latency, and there is no warm open: the worker's own requests aren't throttled.
 */
async function timeToEditable(browser: Browser, rate: number, slowNetwork = false) {
  const context = await newContext(browser);
  const page = await context.newPage();
  const cdp = await throttle(page, rate);
  if (slowNetwork) {
    await cdp.send("Network.enable");
    await cdp.send("Network.emulateNetworkConditions", {
      offline: false,
      latency: 40,
      downloadThroughput: (10 * 1024 * 1024) / 8,
      uploadThroughput: (5 * 1024 * 1024) / 8,
    });
  }
  const cold = await openNew(page);
  let warm = null;
  if (!slowNetwork) {
    await controlled(page);
    await page.waitForTimeout(500);
    warm = await openNew(page);
  }
  await context.close();
  return { rate, slowNetwork, cold, warm };
}

const LINE = "- [ ] A line of an ordinary note with **bold** words and a [link](https://example.com) 42";

/* Typing at the end of a 300-line note, with 50 other notes on the device and the given CPU throttling. */
async function typing(browser: Browser, rate: number) {
  const context = await newContext(browser);
  const page = await context.newPage();
  await openNew(page);
  await seedNotes(page, 50);
  const id = new URL(page.url()).pathname.slice(1);
  const body = Array.from({ length: 300 }, (_, i) => `${LINE} ${i}`).join("\n");
  await page.keyboard.insertText(body);
  await waitForStored(page, id, (content) => content === body);
  await page.reload();
  await expect(editor(page)).toBeFocused();
  await expect(page.locator(".cm-line").first()).toBeVisible();
  // Normal mode, end of the note, a new line below the last one.
  await page.keyboard.press("Escape");
  await page.keyboard.press("G");
  await page.keyboard.press("o");
  await page.waitForTimeout(500);
  const cdp = await throttle(page, rate);
  await cdp.send("Performance.enable");
  const metric = async () => {
    const { metrics } = await cdp.send("Performance.getMetrics");
    const get = (name: string) => metrics.find((m) => m.name === name)?.value ?? 0;
    return { task: get("TaskDuration"), script: get("ScriptDuration"), layout: get("LayoutDuration") + get("RecalcStyleDuration") };
  };
  const profile = process.env.MONOTES_BENCH_PROFILE;
  if (profile) {
    await cdp.send("Profiler.enable");
    await cdp.send("Profiler.setSamplingInterval", { interval: 200 });
    await cdp.send("Profiler.start");
  }
  const typed = "Typing at the end of a long note stays smooth, one keystroke after another, with no stalls or jank";
  await page.evaluate(() => (window.monotesBench.typing = true));
  const before = await metric();
  await page.keyboard.type(typed, { delay: 50 });
  await page.waitForTimeout(500);
  const after = await metric();
  await page.evaluate(() => (window.monotesBench.typing = false));
  if (profile) {
    const { profile: data } = await cdp.send("Profiler.stop");
    await writeFile(`${profile}-${label}-x${rate}.cpuprofile`, JSON.stringify(data));
  }
  const probe = await page.evaluate(() => window.monotesBench);
  // The typed line follows the last one; Vim's `o` may carry the list marker onto it.
  await waitForStored(page, id, (content) => content.startsWith(`${body}\n`) && content.endsWith(typed));
  await context.close();
  const perKey = (value: number) => Math.round((value * 1000 * 100) / typed.length) / 100;
  return {
    rate,
    keys: typed.length,
    keydownToFrame: summary(probe.keydownToFrame),
    slowEventMax: probe.eventDurations.length ? Math.max(...probe.eventDurations) : 0,
    longTasks: probe.longTasks.length,
    longTaskMs: Math.round(probe.longTasks.reduce((a, b) => a + b, 0)),
    commitsPerKey: Math.round((probe.commits / typed.length) * 100) / 100,
    // Main-thread time per keystroke, from Chrome's own counters, including the half second after the last key.
    taskMsPerKey: perKey(after.task - before.task),
    scriptMsPerKey: perKey(after.script - before.script),
    styleLayoutMsPerKey: perKey(after.layout - before.layout),
  };
}

/* Puts `count` notes of about 3 KB each straight into the device database the app created, and returns their ids. */
async function seedNotes(page: Page, count: number) {
  return page.evaluate(async (count) => {
    const alphabet = "0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz";
    const slug = () => Array.from({ length: 10 }, () => alphabet[Math.floor(Math.random() * alphabet.length)]).join("");
    const made = Array.from({ length: count }, (_, i) => ({
      id: slug(),
      owner: "local",
      content: `# Note ${i}\n\n` + "A paragraph of ordinary markdown with words for the sidebar title. ".repeat(45),
      updatedAt: Date.now() - (i + 1) * 60_000,
      cloudStatus: "local" as const,
    }));
    await new Promise<void>((resolve, reject) => {
      const request = indexedDB.open("monotes-db");
      request.onsuccess = () => {
        const db = request.result;
        const tx = db.transaction("notes", "readwrite");
        for (const note of made) tx.objectStore("notes").put(note);
        tx.oncomplete = () => {
          db.close();
          resolve();
        };
        tx.onerror = () => reject(tx.error);
      };
      request.onerror = () => reject(request.error);
    });
    return made.map((note) => note.id);
  }, count);
}

async function waitForStored(page: Page, id: string, test: (content: string) => boolean) {
  let last = "";
  try {
  await expect
    .poll(
      async () =>
        test(
          (last = await page.evaluate(
            (noteId) =>
              new Promise<string>((resolve, reject) => {
                const request = indexedDB.open("monotes-db");
                request.onerror = () => reject(request.error);
                request.onsuccess = () => {
                  const db = request.result;
                  const get = db.transaction("notes", "readonly").objectStore("notes").get(noteId);
                  get.onsuccess = () => {
                    resolve(get.result?.content ?? "");
                    db.close();
                  };
                  get.onerror = () => reject(get.error);
                };
              }),
            id,
          )),
        ),
      { timeout: 15_000 },
    )
    .toBe(true);
  } catch (error) {
    throw new Error(`stored note ends: ${JSON.stringify(last.slice(-200))}`, { cause: error });
  }
}

async function heap(page: Page) {
  const cdp = await page.context().newCDPSession(page);
  await cdp.send("Performance.enable");
  for (let i = 0; i < 3; i++) await cdp.send("HeapProfiler.collectGarbage");
  const { metrics } = await cdp.send("Performance.getMetrics");
  const get = (name: string) => metrics.find((m) => m.name === name)?.value ?? 0;
  await cdp.detach();
  return {
    heapMB: Math.round(get("JSHeapUsedSize") / 1024 / 102.4) / 10,
    nodes: get("Nodes"),
    listeners: get("JSEventListeners"),
  };
}

async function memory(browser: Browser) {
  const context = await newContext(browser);
  const page = await context.newPage();
  await openNew(page);
  const ids = await seedNotes(page, 50);
  await page.goto(`${baseURL}/${ids[0]}`);
  await expect(editor(page)).toBeFocused();
  const start = await heap(page);
  for (const [i, id] of ids.entries()) {
    await page.locator(`a[href="/${id}"]`).first().click();
    await expect(page).toHaveURL(new RegExp(`/${id}$`));
    await expect(editor(page)).toContainText(`# Note ${i}`);
  }
  const after = await heap(page);
  // The same 50 again: growth that continues is a leak, growth that stops is a cache.
  for (const [i, id] of ids.entries()) {
    await page.locator(`a[href="/${id}"]`).first().click();
    await expect(page).toHaveURL(new RegExp(`/${id}$`));
    await expect(editor(page)).toContainText(`# Note ${i}`);
  }
  const again = await heap(page);
  await context.close();
  return { opened: ids.length, start, after, again };
}

async function offline(browser: Browser) {
  const context = await newContext(browser);
  const page = await context.newPage();
  const t0 = Date.now();
  await openNew(page);
  await controlled(page);
  const controlledMs = Date.now() - t0;
  // Let the worker finish filling its caches before counting them.
  await page.waitForTimeout(1500);
  const cached = await page.evaluate(async () => {
    const result: Record<string, { entries: number; kb: number }> = {};
    for (const name of await caches.keys()) {
      const cache = await caches.open(name);
      let bytes = 0;
      const keys = await cache.keys();
      for (const request of keys) bytes += (await (await cache.match(request))!.clone().arrayBuffer()).byteLength;
      result[name.replace(/-[^-]+$/, "")] = { entries: keys.length, kb: Math.round(bytes / 1024) };
    }
    return result;
  });
  await context.setOffline(true);
  await page.evaluate(() => (window.monotesBench = { ...window.monotesBench, editableAt: null, focusedAt: null }));
  const open = await openNew(page);
  await context.close();
  return { controlledMs, cached, offlineNew: open };
}

function summary(values: number[]) {
  const sorted = [...values].sort((a, b) => a - b);
  const at = (p: number) => Math.round((sorted[Math.min(sorted.length - 1, Math.floor(sorted.length * p))] ?? 0) * 10) / 10;
  return { count: values.length, p50: at(0.5), p95: at(0.95), max: at(1) };
}

const want = (name: string) => !only || only.includes(name);

const browser = await chromium.launch();
const result: Record<string, unknown> = { label, at: new Date().toISOString() };
try {
  if (want("js")) {
    result.js = [];
    for (const [route, returning] of [
      ["/about", false],
      ["/", false],
      ["/", true],
      ["/new", true],
      ["/trash", true],
      ["/signin", true],
      ["/agents", true],
      ["/agent-access", true],
      ["/privacy", true],
    ] as const) {
      (result.js as unknown[]).push({ returning, ...(await routeJs(browser, route, returning)) });
    }
  }
  if (want("open")) {
    result.open = [];
    for (let i = 0; i < Number(process.env.MONOTES_BENCH_OPEN_REPEAT ?? "1"); i++) {
      (result.open as unknown[]).push(
        await timeToEditable(browser, 1),
        await timeToEditable(browser, 4),
        await timeToEditable(browser, 4, true),
      );
    }
  }
  if (want("typing")) result.typing = [await typing(browser, 1), await typing(browser, 4)];
  if (want("memory")) result.memory = await memory(browser);
  if (want("offline")) result.offline = await offline(browser);
} finally {
  await browser.close();
}
await appendFile(out, JSON.stringify(result) + "\n");
console.log(JSON.stringify(result, null, 1));
export {};
