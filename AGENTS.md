# Monotes

To prove a change works in the running app (start it, drive it like a user, screenshots, video, test sign-in), follow `.agents/skills/verify-monotes/SKILL.md`.

## UI
Build UI with Sodium: follow `.agents/skills/sodium/SKILL.md` and its components in `src/components/sodium/`.

One override to Sodium: every type role is set in Commit Mono, not Inter Display. Notes are edited with Vim, whose motions, block selections and block cursor need equal-width characters, and the rest of the app matches the editor. Keep using the type roles (`type-title`, `type-body`, `type-label`, ...); `--font-sans` in `src/components/sodium/tokens.css` carries the mono stack. Never add a sans or proportional face.

Before finishing UI work, run `bun run lint:sodium`, `bun run lint` and `bun run typecheck`.

## Checks
Each rule with an enforcer fails CI when broken, and the error names the fix. When a mistake recurs, add a row and enforce it as high up as it goes: structure, then types, then lint, then a test.

| Rule | Enforced by |
|---|---|
| Commit Mono is the only face | `tests/unit/fonts.test.ts`; lint on `next/font` and `fontFamily` |
| Copy uses CONTEXT.md's terms | `monotes/context-terms`, which reads CONTEXT.md's `_Avoid_` lines |
| A page's title is its own name; the root layout adds "· Monotes" | `monotes/no-site-name-in-title` |
| Every page is listed, crawlable or private in `src/lib/pages.ts` | `tests/unit/pages.test.ts` |
| Lint passes with zero warnings, React Compiler rules included | `--max-warnings 0` in both lint scripts |
| Copy that states a limit or retention period changes with it: search for the old number | Nothing yet |
