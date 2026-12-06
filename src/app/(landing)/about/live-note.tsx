"use client";

import { useRef } from "react";
import { Tag } from "@/components/sodium/ui/tag";
import { cn } from "@/lib/sodium/utils";
import { AGENT_NAME, FINAL, NOTE_NAME, frameAt, type Frame } from "./live-note-script";
import { useLoopClock } from "./use-loop-clock";

const DESCRIPTION = `A note called ${NOTE_NAME} in Vim. A person types at its last line while ${AGENT_NAME} replaces the Testing section. The agent's three lines merge in, highlighted under its name, and the person's typing carries on below them. An activity log lists the agent's read, its merged edit, the person's save and the three versions kept.`;

/*
 * The hero's illustration: a Monotes note drawn in text, playing the script in
 * live-note-script.ts. It is a picture, so it is one image to a screen reader.
 */
export function LiveNote() {
  const root = useRef<HTMLDivElement>(null);
  const frame = frameAt(useLoopClock(root, FINAL));

  return (
    <div ref={root} role="img" aria-label={DESCRIPTION} className="grid md:grid-cols-3">
      <Editor frame={frame} />
      <Activity frame={frame} />
    </div>
  );
}

function Editor({ frame }: { frame: Frame }) {
  const { lines, cursor, mode, typing, command } = frame;
  const firstAgentLine = lines.findIndex((line) => line.agent);
  return (
    <div aria-hidden="true" className="flex min-w-0 flex-col md:col-span-2">
      <div className="panel-head">
        <span className="truncate">{NOTE_NAME}</span>
        <span className="ms-auto flex items-center gap-2">
          <Tag size="sm" variant="outline">
            Connected
          </Tag>
        </span>
      </div>
      {/* Tall enough for the note after the merge, so nothing below moves when the agent's lines land. */}
      <div className="min-h-71 overflow-hidden py-3 type-code-sm">
        {lines.map((line, index) => (
          <div key={index} className={cn("flex min-h-5 items-center whitespace-pre", line.agent && "bg-selected")}>
            <span className="w-9 shrink-0 pe-3 text-end text-text-3">{index + 1}</span>
            <span className={cn("min-w-0", line.text.startsWith("#") ? "text-text-1" : "text-text-2", line.agent && "text-text-1")}>
              <LineText text={line.text} cursor={index === cursor.line ? cursor.col : null} mode={mode} typing={typing} />
            </span>
            {index === firstAgentLine && (
              <span className="ms-auto me-3 hidden border border-line bg-page px-1.5 type-micro text-text-2 sm:inline">
                {AGENT_NAME}
              </span>
            )}
          </div>
        ))}
      </div>
      <div className="mt-auto flex items-center justify-between border-t border-line bg-panel px-3 py-1 type-code-sm">
        <span className={cn(mode === "INSERT" ? "text-text-1" : "text-text-2")}>
          {mode === "INSERT" ? "-- INSERT --" : "NORMAL"}
        </span>
        <span className="text-text-3">
          {cursor.line + 1}:{cursor.col + 1}
        </span>
      </div>
      <div className="min-h-7 truncate px-3 py-1 type-code-sm text-text-2">{command}</div>
    </div>
  );
}

/* A line with the cursor in it: a thin bar while inserting, a block over the character in normal mode. */
function LineText({ text, cursor, mode, typing }: { text: string; cursor: number | null; mode: Frame["mode"]; typing: boolean }) {
  if (cursor === null) return <>{text || " "}</>;
  if (mode === "INSERT") {
    return (
      <>
        {text}
        <span className={cn("caret", !typing && "opacity-60")} />
      </>
    );
  }
  return (
    <>
      {text.slice(0, cursor)}
      <span className="bg-(--caret) text-text-inverse">{text[cursor] ?? " "}</span>
      {text.slice(cursor + 1)}
    </>
  );
}

function Activity({ frame }: { frame: Frame }) {
  return (
    <div aria-hidden="true" className="flex min-w-0 flex-col border-t border-line md:border-t-0 md:border-s">
      <div className="panel-head">
        <span>Activity</span>
        <span className="ms-auto type-micro text-text-3">2 editing</span>
      </div>
      <ol className="flex flex-col">
        {frame.log.map((entry) => (
          <li key={entry.at} className="rule-row flex flex-col gap-1 px-3 py-2.5">
            <span className={cn("type-label-sm", entry.machine ? "bracketed text-text-2" : "text-text-1")}>{entry.actor}</span>
            <span className="flex flex-wrap items-baseline justify-between gap-x-3 type-code-sm">
              <span className="text-text-1">{entry.action}</span>
              <span className="text-text-3">{entry.result}</span>
            </span>
          </li>
        ))}
      </ol>
      {frame.log.length === 0 && <p className="px-3 py-2.5 type-code-sm text-text-3">Waiting for edits</p>}
    </div>
  );
}
