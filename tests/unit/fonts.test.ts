// @vitest-environment node
import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

// Notes are edited with Vim, whose motions and block cursor need equal-width characters, so every type role is set in
// Commit Mono. Sodium's registry ships Inter Display for --font-sans; re-adding a Sodium file can bring it back.
const SRC = path.join(__dirname, "../../src");
const MONO = /^"Commit Mono",/;

const cssFiles = () =>
  readdirSync(SRC, { recursive: true, encoding: "utf8" })
    .filter((file) => file.endsWith(".css"))
    .map((file) => ({ file, css: readFileSync(path.join(SRC, file), "utf8") }));

describe("fonts", () => {
  it("sets both font stacks in src/components/sodium/tokens.css to Commit Mono", () => {
    const tokens = readFileSync(path.join(SRC, "components/sodium/tokens.css"), "utf8");
    for (const name of ["--font-sans", "--font-mono"]) {
      const value = tokens.match(new RegExp(`${name}:\\s*([^;]+);`))?.[1];
      expect(value, `${name} must start with "Commit Mono", the face every type role uses`).toMatch(MONO);
    }
  });

  it("loads no face but Commit Mono", () => {
    for (const { file, css } of cssFiles()) {
      for (const face of css.match(/@font-face\s*{[^}]*}/g) ?? []) {
        expect(face, `${file} loads a face other than Commit Mono`).toMatch(/font-family:\s*"Commit Mono"/);
      }
    }
  });
});
