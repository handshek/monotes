import { describe, expect, it } from "vitest";
import { api } from "../../convex/_generated/api";
import { enableNote, setup, signIn } from "./backend-helpers";

/*
 * Signing out deletes the session, and every query and mutation then reads
 * as signed out even though the browser's token hasn't expired yet. The two
 * actions that mint agent credentials must refuse that token too: otherwise
 * a token copied before sign-out could still create a key that never expires.
 */
describe("actions after signing out", () => {
  it("refuses to start an agent pairing with an unexpired token whose session ended", async () => {
    const t = setup();
    const alice = await signIn(t, "Alice");
    await enableNote(alice.as, "Gone000001", "# Private\n");
    await t.run((ctx) => ctx.db.delete(alice.sessionId));

    const result = await alice.as.action(api.pairing.start, {
      noteId: "Gone000001",
      name: "Codex",
      access: "edit",
      siteOrigin: "http://localhost:3000",
    });
    expect(result).toEqual({ status: "signed_out" });
    expect(await t.run((ctx) => ctx.db.query("agentPairings").collect())).toEqual([]);
  });

  it("refuses to create an agent key with an unexpired token whose session ended", async () => {
    const t = setup();
    const alice = await signIn(t, "Alice");
    await t.run((ctx) => ctx.db.delete(alice.sessionId));

    expect(await alice.as.action(api.agents.createConnection, { name: "Codex" })).toEqual({ status: "signed_out" });
    expect(await t.run((ctx) => ctx.db.query("agentConnections").collect())).toEqual([]);
  });


  it("treats a token without a session as signed out", async () => {
    const t = setup();
    const alice = await signIn(t, "Alice");
    const sessionless = t.withIdentity({ subject: alice.userId });

    expect(await sessionless.action(api.agents.createConnection, { name: "Codex" })).toEqual({ status: "signed_out" });
  });
});
