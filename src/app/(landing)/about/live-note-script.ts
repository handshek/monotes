/*
 * The hero's live note, as a pure function of time. A person types at the end
 * of a plan in Vim while Claude Code replaces the Testing section; the agent's
 * lines merge in above the cursor, which keeps going. `frameAt` is what the
 * screen shows at a moment of the loop, so the loop is testable and a
 * reduced-motion visitor gets `FINAL` without any of it moving.
 */

export const NOTE_NAME = "release-plan.md";
export const AGENT_NAME = "Claude Code";

const BASE = [
  "# Release plan",
  "",
  "## Scope",
  "- Sync connected notes across devices",
  "- Vim keys on by default",
  "",
  "## Testing",
  "- TODO: write the test plan",
  "",
  "## Rollout",
  "- ",
];
const REPLACED = 7;
export const AGENT_LINES = ["- Unit: merge, refuse, restore", "- e2e on Chromium and WebKit", "- One pass on a real phone"];
const FIRST = "Beta for 50 people";
const SECOND = ", then everyone";
export const TYPED = FIRST + SECOND;

const CHAR = 75;
export const T = {
  type1: 900,
  read: 1400,
  agent: 3300,
  type2: 3900,
  esc: 6000,
  colon: 6500,
  w: 6750,
  enter: 7200,
  changes: 8800,
  loop: 15000,
} as const;
/* A moment after everything has happened, for reduced motion and the server render. */
export const FINAL = 12000;

export type Line = { text: string; agent: boolean };
export type LogEntry = { at: number; actor: string; machine: boolean; action: string; result: string };
export type Frame = {
  lines: Line[];
  cursor: { line: number; col: number };
  mode: "INSERT" | "NORMAL";
  typing: boolean;
  command: string;
  log: LogEntry[];
};

const LOG: LogEntry[] = [
  { at: T.read, actor: "claude-code", machine: true, action: `read ${NOTE_NAME}`, result: "v41" },
  { at: T.agent, actor: "claude-code", machine: true, action: "replace ## Testing", result: "merged v42" },
  { at: T.enter, actor: "you", machine: false, action: ":w", result: "saved v43" },
  { at: T.changes, actor: "changes", machine: true, action: "3 versions kept", result: "restore any" },
];

function typedBy(t: number) {
  const first = Math.min(FIRST.length, Math.max(0, Math.floor((t - T.type1) / CHAR)));
  const second = Math.min(SECOND.length, Math.max(0, Math.floor((t - T.type2) / CHAR)));
  return first + second;
}

export function frameAt(time: number): Frame {
  const t = ((time % T.loop) + T.loop) % T.loop;
  const merged = t >= T.agent;
  const lines = BASE.flatMap<Line>((text, index) =>
    index === REPLACED && merged ? AGENT_LINES.map((line) => ({ text: line, agent: true })) : [{ text, agent: false }],
  );
  const typed = typedBy(t);
  const last = lines.length - 1;
  lines[last] = { text: `- ${TYPED.slice(0, typed)}`, agent: false };

  const mode = t < T.esc ? "INSERT" : "NORMAL";
  const end = lines[last].text.length;
  // Leaving insert mode moves Vim's cursor back onto the last character.
  const col = mode === "INSERT" ? end : end - 1;
  const typing =
    (t >= T.type1 && t < T.type1 + FIRST.length * CHAR) || (t >= T.type2 && t < T.type2 + SECOND.length * CHAR);

  let command = "";
  if (t >= T.agent && t < T.agent + 2400) command = `${AGENT_NAME} edited this note`;
  else if (t >= T.colon && t < T.enter) command = t >= T.w ? ":w" : ":";
  else if (t >= T.enter && t < T.enter + 2600) command = `"${NOTE_NAME}" written`;

  return {
    lines,
    cursor: { line: last, col },
    mode,
    typing,
    command,
    log: LOG.filter((entry) => t >= entry.at),
  };
}
