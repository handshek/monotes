"use client";

import { useRef, useState, type CSSProperties } from "react";
import { useLoopClock } from "./use-loop-clock";

/*
 * The closing band's wordmark: "monotes" in block letters, sitting in a field
 * of characters that ripples out from it like rings on water. Moving the
 * pointer over the field moves the rings' centre. One grid of COLS by ROWS
 * characters, scaled to the column's width, so it reads the same on a phone.
 */

const WORDMARK = [
  "███╗   ███╗ ██████╗ ███╗   ██╗ ██████╗ ████████╗███████╗███████╗",
  "████╗ ████║██╔═══██╗████╗  ██║██╔═══██╗╚══██╔══╝██╔════╝██╔════╝",
  "██╔████╔██║██║   ██║██╔██╗ ██║██║   ██║   ██║   █████╗  ███████╗",
  "██║╚██╔╝██║██║   ██║██║╚██╗██║██║   ██║   ██║   ██╔══╝  ╚════██║",
  "██║ ╚═╝ ██║╚██████╔╝██║ ╚████║╚██████╔╝   ██║   ███████╗███████║",
  "╚═╝     ╚═╝ ╚═════╝ ╚═╝  ╚═══╝ ╚═════╝    ╚═╝   ╚══════╝╚══════╝",
];
export const COLS = 96;
export const ROWS = 14;
const MARK_WIDTH = WORDMARK[0].length;
const LEFT = Math.floor((COLS - MARK_WIDTH) / 2);
const TOP = Math.floor((ROWS - WORDMARK.length) / 2);
const RESTING = { x: COLS / 2, y: ROWS / 2 };
const RAMP = " ..·:-=+*";
// Commit Mono's advance is 0.6 em, so this font size fits COLS characters across the container.
const FIT = `calc(100cqw / ${COLS * 0.6})`;

/* One row of the field at time t (ms), split around the wordmark so the letters can take the ink colour. */
export function fieldRow(y: number, t: number, centre: { x: number; y: number }) {
  const cell = (x: number) => {
    // Cells are about twice as tall as wide, so stretch y to keep the rings round.
    const distance = Math.hypot(x - centre.x, (y - centre.y) * 2.1);
    const wave = Math.sin(distance / 2.6 - t / 260) * 0.6 + Math.sin(x / 9 + y / 3 + t / 900) * 0.4;
    const fade = Math.max(0, 1 - distance / (COLS * 0.8));
    const level = Math.round(((wave + 1) / 2) * fade * (RAMP.length - 1));
    return RAMP[Math.max(0, Math.min(RAMP.length - 1, level))];
  };
  const span = (from: number, to: number) => Array.from({ length: to - from }, (_, i) => cell(from + i)).join("");
  const mark = WORDMARK[y - TOP];
  if (mark === undefined) return { before: span(0, COLS), mark: "", after: "" };
  return { before: span(0, LEFT), mark, after: span(LEFT + MARK_WIDTH, COLS) };
}

export function AsciiField() {
  const root = useRef<HTMLDivElement>(null);
  const [centre, setCentre] = useState(RESTING);
  const time = useLoopClock(root, 4200, 80);

  return (
    <div
      ref={root}
      aria-hidden="true"
      className="@container w-full overflow-hidden select-none"
      onPointerMove={(event) => {
        const box = event.currentTarget.getBoundingClientRect();
        setCentre({
          x: Math.round(((event.clientX - box.left) / box.width) * COLS),
          y: Math.round(((event.clientY - box.top) / box.height) * ROWS),
        });
      }}
      onPointerLeave={() => {
        setCentre(RESTING);
      }}
    >
      {/* The size is set by --fit, a custom property, since it depends on the column's width. */}
      <pre className="type-code-sm whitespace-pre text-text-3">
        <span className="block text-(length:--fit) leading-none" style={{ "--fit": FIT } as CSSProperties}>
        {Array.from({ length: ROWS }, (_, y) => {
          const row = fieldRow(y, time, centre);
          return (
            <span key={y} className="block">
              {row.before}
              <span className="text-text-1">{row.mark}</span>
              {row.after}
            </span>
          );
        })}
        </span>
      </pre>
    </div>
  );
}
