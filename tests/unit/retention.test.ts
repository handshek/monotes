import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { z } from "zod";
import { api } from "../../convex/_generated/api";
import { AGENT_CHECKPOINT_WINDOW_MS } from "../../convex/lib/retention";
import { agentFetch, createAgent, enableNote, setup, signIn, type Backend, type Owner } from "./backend-helpers";

const NOTE = "Note000001";
const MINUTE = 60 * 1000;

const noteBody = z.object({ note: z.object({ version: z.string(), content: z.string() }) });

type Call = ReturnType<typeof agentFetch>;

let requests = 0;
/* Read the note, then send one edit against what was read, as an agent does. */
async function agentEdit(call: Call, edits: unknown[]) {
  const { note } = noteBody.parse((await call(`notes/${NOTE}`)).json);
  requests++;
  const response = await call(`notes/${NOTE}`, {
    method: "PATCH",
    body: { version: note.version, requestId: `req-${String(requests).padStart(8, "0")}`, edits },
  });
  expect(response.status).toBe(200);
}

async function addAgent(t: Backend, owner: Owner, name: string) {
  const agent = await createAgent(owner, name);
  await owner.mutation(api.agents.setGrant, { noteId: NOTE, connectionId: agent.connectionId, access: "edit" });
  return agentFetch(t, agent.token);
}

async function agentCheckpoints(owner: Owner) {
  const items = await owner.query(api.collab.checkpoints, { noteId: NOTE });
  return items.filter((item) => item.reason === "before_agent_edit").reverse();
}

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date("2026-12-01T12:00:00Z"));
});
afterEach(() => {
  vi.useRealTimers();
});

describe("checkpoints before agent edits", () => {
  it("shares one checkpoint across a run of small edits by the same agent", async () => {
    const t = setup();
    const { as: owner } = await signIn(t);
    await enableNote(owner, NOTE, "# Plan\n");
    const claude = await addAgent(t, owner, "Claude Code");
    for (const line of ["one", "two", "three"]) {
      await agentEdit(claude, [{ type: "append", text: `- ${line}\n` }]);
      vi.advanceTimersByTime(MINUTE);
    }

    const checkpoints = await agentCheckpoints(owner);
    expect(checkpoints).toHaveLength(1);
    expect(await owner.query(api.collab.checkpointText, { noteId: NOTE, checkpointId: checkpoints[0].id })).toMatchObject({
      text: "# Plan\n",
    });
    // Each edit still has its own exact before and after text.
    const edits = (await owner.query(api.collab.activity, { noteId: NOTE })).filter((item) => item.kind === "agent_edit");
    expect(edits.map((item) => item.checkpointId)).toEqual([checkpoints[0].id, checkpoints[0].id, checkpoints[0].id]);
    const last = edits[0];
    expect((await owner.query(api.collab.versionText, { noteId: NOTE, version: last.fromVersion }))?.text).toBe(
      "# Plan\n- one\n- two\n",
    );
    expect((await owner.query(api.collab.versionText, { noteId: NOTE, version: last.toVersion }))?.text).toBe(
      "# Plan\n- one\n- two\n- three\n",
    );
  });

  it("saves a new checkpoint after the window, after another agent, and after a large change", async () => {
    const t = setup();
    const { as: owner } = await signIn(t);
    await enableNote(owner, NOTE, "# Plan\n");
    const claude = await addAgent(t, owner, "Claude Code");
    const codex = await addAgent(t, owner, "Codex");

    await agentEdit(claude, [{ type: "append", text: "a\n" }]);
    vi.advanceTimersByTime(AGENT_CHECKPOINT_WINDOW_MS);
    await agentEdit(claude, [{ type: "append", text: "b\n" }]);
    expect(await agentCheckpoints(owner)).toHaveLength(2);

    await agentEdit(codex, [{ type: "append", text: "c\n" }]);
    await agentEdit(claude, [{ type: "append", text: "d\n" }]);
    expect((await agentCheckpoints(owner)).map((item) => item.agentName)).toEqual([
      "Claude Code",
      "Claude Code",
      "Codex",
      "Claude Code",
    ]);

    // This edit shares the last checkpoint; the next one finds the note
    // 1,500 characters longer than that checkpoint and saves its own.
    await agentEdit(claude, [{ type: "append", text: "x".repeat(1_500) }]);
    expect(await agentCheckpoints(owner)).toHaveLength(4);
    await agentEdit(claude, [{ type: "append", text: "e\n" }]);
    const checkpoints = await agentCheckpoints(owner);
    expect(checkpoints).toHaveLength(5);
    const text = await owner.query(api.collab.checkpointText, { noteId: NOTE, checkpointId: checkpoints[4].id });
    expect(text?.text).toHaveLength("# Plan\na\nb\nc\nd\n".length + 1_500);
  });

  it("starts a new checkpoint after a restore", async () => {
    const t = setup();
    const { as: owner } = await signIn(t);
    const { epoch } = await enableNote(owner, NOTE, "first\n");
    const claude = await addAgent(t, owner, "Claude Code");
    await agentEdit(claude, [{ type: "replace", old: "first", new: "second" }]);
    const [checkpoint] = await agentCheckpoints(owner);
    const restored = await owner.mutation(api.collab.restoreCheckpoint, {
      noteId: NOTE,
      epoch,
      checkpointId: checkpoint.id,
      expectedVersion: 1,
    });
    expect(restored.status).toBe("ok");
    await agentEdit(claude, [{ type: "replace", old: "first", new: "third" }]);
    expect(await agentCheckpoints(owner)).toHaveLength(2);
  });
});
