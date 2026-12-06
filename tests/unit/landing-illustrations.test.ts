import { describe, expect, it } from "vitest";
import { COLS, ROWS, fieldRow } from "@/app/(landing)/about/ascii-field";
import { AGENT_LINES, FINAL, T, TYPED, frameAt } from "@/app/(landing)/about/live-note-script";

describe("the hero's live note", () => {
  it("starts as the plain plan, in insert mode, with nothing in the log", () => {
    const frame = frameAt(0);
    expect(frame.lines.some((line) => line.agent)).toBe(false);
    expect(frame.lines.at(-1)?.text).toBe("- ");
    expect(frame.mode).toBe("INSERT");
    expect(frame.log).toEqual([]);
  });

  it("merges the agent's lines above the cursor while the person keeps typing", () => {
    const before = frameAt(T.agent - 1);
    const after = frameAt(T.agent);
    expect(after.lines.filter((line) => line.agent).map((line) => line.text)).toEqual(AGENT_LINES);
    // The person's line keeps its text and moves down by the lines the agent added.
    expect(after.lines.at(-1)?.text).toBe(before.lines.at(-1)?.text);
    expect(after.cursor.line).toBe(before.cursor.line + AGENT_LINES.length - 1);
    expect(after.command).toBe("Claude Code edited this note");
  });

  it("ends saved in normal mode, with the cursor on the last character and every log entry", () => {
    const frame = frameAt(FINAL);
    expect(frame.lines.at(-1)?.text).toBe(`- ${TYPED}`);
    expect(frame.mode).toBe("NORMAL");
    expect(frame.cursor.col).toBe(frame.lines.at(-1)!.text.length - 1);
    expect(frame.typing).toBe(false);
    expect(frame.log.map((entry) => entry.result)).toEqual(["v41", "merged v42", "saved v43", "restore any"]);
  });

  it("loops", () => {
    expect(frameAt(T.loop + 10)).toEqual(frameAt(10));
  });
});

describe("the closing wordmark field", () => {
  it("fills every row to the full width, with the wordmark in the middle rows only", () => {
    const centre = { x: COLS / 2, y: ROWS / 2 };
    const rows = Array.from({ length: ROWS }, (_, y) => fieldRow(y, 1234, centre));
    for (const row of rows) expect([...(row.before + row.mark + row.after)]).toHaveLength(COLS);
    expect(rows.filter((row) => row.mark).length).toBe(6);
    expect(rows[0].mark).toBe("");
  });
});
