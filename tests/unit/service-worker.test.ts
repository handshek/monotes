// @vitest-environment node
import { readFileSync } from "node:fs";
import { runInNewContext } from "node:vm";
import { describe, expect, it } from "vitest";

const source = readFileSync(new URL("../../public/sw.js", import.meta.url), "utf8");
const ORIGIN = "https://monotes.test";

type Listener = (event: unknown) => void;

/* Runs public/sw.js against an in-memory Cache Storage and a fetch that is either online or offline. */
function loadWorker({ online }: { online: boolean }) {
  const listeners = new Map<string, Listener>();
  const stores = new Map<string, Map<string, Response>>();
  const puts: string[] = [];
  const fetched: { url: string; credentials?: string; headers?: HeadersInit }[] = [];
  const key = (request: Request | string) => new URL(typeof request === "string" ? request : request.url, ORIGIN).pathname;
  const open = async (name: string) => {
    const store = stores.get(name) ?? new Map<string, Response>();
    stores.set(name, store);
    return {
      match: async (request: Request | string) => store.get(key(request))?.clone(),
      put: async (request: Request | string, response: Response) => {
        puts.push(key(request));
        store.set(key(request), response);
      },
    };
  };
  const caches = {
    open,
    keys: async () => [...stores.keys()],
    delete: async (name: string) => stores.delete(name),
    match: async (request: Request | string, options: { cacheName: string }) => (await open(options.cacheName)).match(request),
  };
  const fetch = async (input: Request | string, init?: RequestInit) => {
    const url = new URL(typeof input === "string" ? input : input.url, ORIGIN).toString();
    fetched.push({ url, credentials: init?.credentials, headers: init?.headers });
    if (!online) throw new TypeError("Failed to fetch");
    return new Response(`<script src="/_next/static/chunks/app.js"></script>${url}`, { status: 200 });
  };
  const self = {
    location: new URL(`${ORIGIN}/sw.js?v=build-1`),
    addEventListener: (type: string, listener: Listener) => listeners.set(type, listener),
    skipWaiting: async () => {},
    clients: { claim: async () => {} },
    registration: {},
  };
  runInNewContext(source, { self, caches, fetch, URL, Response, Set, Promise, Error, TypeError, Array });

  async function dispatch(type: string, data: object) {
    const waits: Promise<unknown>[] = [];
    let response: Promise<Response> | undefined;
    listeners.get(type)!({
      ...data,
      waitUntil: (promise: Promise<unknown>) => waits.push(promise),
      respondWith: (promise: Promise<Response>) => (response = promise),
    });
    await Promise.all(waits);
    return response;
  }

  return {
    stores,
    puts,
    fetched,
    install: () => dispatch("install", {}),
    activate: () => dispatch("activate", {}),
    request: (path: string, init: { method?: string; mode?: string; origin?: string } = {}) =>
      dispatch("fetch", {
        request: { url: `${init.origin ?? ORIGIN}${path}`, method: init.method ?? "GET", mode: init.mode ?? "cors" },
        preloadResponse: Promise.resolve(undefined),
      }),
  };
}

describe("service worker", () => {
  it("caches the shell pages without cookies, plus the files they reference", async () => {
    const worker = loadWorker({ online: true });
    await worker.install();
    const shellPages = worker.fetched.filter(({ url }) => !url.includes("/_next/") && !url.includes("/fonts/") && !url.includes("favicon"));
    expect(shellPages.map(({ url }) => new URL(url).pathname)).toEqual(["/", "/new", "/offlineApp"]);
    expect(shellPages.every(({ credentials }) => credentials === "omit")).toBe(true);
    // The proxy serves the note list, not the landing page, to a cookieless fetch with this header.
    expect(shellPages.every(({ headers }) => new Headers(headers).get("x-monotes-offline-shell") === "1")).toBe(true);
    expect([...worker.stores.keys()]).toEqual(["monotes-shell-build-1", "monotes-static-build-1"]);
    expect([...worker.stores.get("monotes-static-build-1")!.keys()]).toContain("/_next/static/chunks/app.js");
  });

  it("never caches a page the browser loads", async () => {
    const worker = loadWorker({ online: true });
    for (const path of ["/", "/new", "/abcdefghij"]) {
      const response = await worker.request(path, { mode: "navigate" });
      expect(await response!.text()).toContain(path);
    }
    expect(worker.puts).toEqual([]);
  });

  it("leaves the API, sign-in, RSC requests, writes and other origins to the browser", async () => {
    const worker = loadWorker({ online: true });
    expect(await worker.request("/api/auth", { method: "POST" })).toBeUndefined();
    expect(await worker.request("/api/agent/v1/notes")).toBeUndefined();
    expect(await worker.request("/signin", { mode: "navigate" })).toBeUndefined();
    expect(await worker.request("/agent-access", { mode: "navigate" })).toBeUndefined();
    expect(await worker.request("/abcdefghij?_rsc=1")).toBeUndefined();
    expect(await worker.request("/api/1.25.4/sync", { origin: "https://happy-otter-123.convex.cloud" })).toBeUndefined();
  });

  it("serves the cached shell for note routes when the network fails", async () => {
    const online = loadWorker({ online: true });
    await online.install();
    const offline = loadWorker({ online: false });
    // Same Cache Storage, as after the browser restarts the worker.
    for (const [name, store] of online.stores) offline.stores.set(name, store);

    expect(await (await offline.request("/abcdefghij", { mode: "navigate" }))!.text()).toContain("/offlineApp");
    expect(await (await offline.request("/", { mode: "navigate" }))!.text()).toContain(`${ORIGIN}/`);
    await expect(offline.request("/abc", { mode: "navigate" })).resolves.toBeUndefined();
    await expect(offline.request("/abcdefghi!", { mode: "navigate" })).resolves.toBeUndefined();
  });

  it("deletes the previous build's caches when a new build takes over", async () => {
    const worker = loadWorker({ online: true });
    worker.stores.set("monotes-shell-build-0", new Map());
    worker.stores.set("monotes-static-build-0", new Map());
    worker.stores.set("someone-else", new Map());
    await worker.install();
    await worker.activate();
    expect([...worker.stores.keys()].sort()).toEqual(["monotes-shell-build-1", "monotes-static-build-1", "someone-else"]);
  });
});
