/// <reference types="vite/client" />
import { convexTest } from "convex-test";
import { ChangeSet, type ChangeSpec } from "@codemirror/state";
import { api } from "../../convex/_generated/api";
import schema from "../../convex/schema";
import { serializeChanges, toText } from "../../convex/lib/collabCore";
import { AGENT_PROXY_SECRET_HEADER } from "../../convex/lib/agentProxySecret";

export const modules = import.meta.glob("../../convex/**/*.ts");

export const PROXY_SECRET = "test-proxy-secret-0123456789abcdef";

export function setup() {
  process.env.MONOTES_AGENT_PROXY_SECRET = PROXY_SECRET;
  return convexTest(schema, modules);
}

/* Headers for a request as the Monotes proxy sends it. */
export function viaProxy(headers: Record<string, string> = {}): Record<string, string> {
  return { [AGENT_PROXY_SECRET_HEADER]: PROXY_SECRET, ...headers };
}

export type Backend = ReturnType<typeof setup>;

export async function signIn(t: Backend, name = "Owner") {
  const { userId, sessionId } = await t.run(async (ctx) => {
    const userId = await ctx.db.insert("users", { name });
    const sessionId = await ctx.db.insert("authSessions", { userId, expirationTime: Date.now() + 30 * 24 * 60 * 60 * 1000 });
    return { userId, sessionId };
  });
  return { userId, sessionId, as: t.withIdentity({ subject: `${userId}|${sessionId}` }) };
}

export type Owner = Awaited<ReturnType<typeof signIn>>["as"];

/* A browser-like collaboration client that tracks its confirmed version and sequence numbers. */
export class TestClient {
  version = 0;
  seq = 0;
  text: string;
  constructor(
    readonly owner: Owner,
    readonly noteId: string,
    readonly epoch: string,
    readonly clientId: string,
    text: string,
    version = 0,
  ) {
    this.text = text;
    this.version = version;
  }
  change(spec: ChangeSpec) {
    const changes = ChangeSet.of(spec, toText(this.text).length);
    this.seq++;
    return { seq: this.seq, changes: serializeChanges(changes), apply: () => changes.apply(toText(this.text)).toString() };
  }
  async push(updates: { seq: number; changes: string }[], baseVersion = this.version) {
    return this.owner.mutation(api.collab.pushUpdates, {
      noteId: this.noteId,
      epoch: this.epoch,
      clientId: this.clientId,
      baseVersion,
      updates: updates.map(({ seq, changes }) => ({ seq, changes })),
    });
  }
  /* Pull the server's accepted text and version, as the browser does after receiving steps. */
  async sync() {
    const snapshot = await this.owner.query(api.collab.snapshot, { noteId: this.noteId });
    if (snapshot.status !== "ok") throw new Error(snapshot.status);
    this.text = snapshot.text;
    this.version = snapshot.version;
  }
}

export async function enableNote(owner: Owner, noteId: string, text: string) {
  const result = await owner.mutation(api.collab.enable, { noteId, localText: text });
  if (result.status !== "enabled") throw new Error(`enable failed: ${result.status}`);
  return result;
}

export async function createAgent(owner: Owner, name = "Claude Code") {
  const result = await owner.action(api.agents.createConnection, { name });
  if (result.status !== "created") throw new Error(result.status);
  return result;
}

export function agentFetch(t: Backend, token: string) {
  return async (path: string, init: { method?: string; body?: unknown } = {}) => {
    const response = await t.fetch(`/agent/v1/${path}`, {
      method: init.method ?? "GET",
      headers: viaProxy({
        Authorization: `Bearer ${token}`,
        ...(init.body === undefined ? {} : { "Content-Type": "application/json" }),
      }),
      body: init.body === undefined ? undefined : JSON.stringify(init.body),
    });
    const json: unknown = await response.json();
    return { status: response.status, json, headers: response.headers };
  };
}
