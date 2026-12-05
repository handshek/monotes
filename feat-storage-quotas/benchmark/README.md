# Storage benchmark: bytes written by agent edits

`storage.bench.test.ts` was copied into `tests/unit/` of each checkout (origin/master at 4e5d334, feat/storage-quotas), run with `bunx vitest run`, then removed. It connects a 50,000-character note, then an agent reads the note and ticks off one task line per edit through the agent API. It sums the UTF-8 JSON size of the rows added to noteSteps, noteCheckpoints, noteCheckpointBodies and noteActivity.

- Burst: 1,000 edits, one every 1.2 s (read + edit = 100 requests a minute, under the 120/min key limit).
- Spread: 100 edits, one every 11 minutes (past the 10-minute sharing window).

Runs: 3 per side, alternated master/branch. Every run gave identical bytes, because the work is deterministic (fake clock, in-memory convex-test backend). All edits returned 200, and every task line was ticked in the final text.

| Case | master | branch |
| --- | --- | --- |
| Burst, total | 52,161,504 B | 1,175,034 B |
| Burst, checkpoints saved | 1,005 | 12 |
| Spread, total | 5,189,935 B | 5,189,935 B |

Limiter: before the change, one full copy of the note (about 51 KB) per agent edit. After it, the steps (about 317 B each) and activity rows (about 242 B each) dominate, plus 12 checkpoints over the run: the periodic one every 200 versions that master also saves, and a new agent checkpoint each time the 10-minute sharing window ends (the run lasts 20 minutes; each edit changes 2 characters, so the one-tenth rule never fires). Spread-out edits still save one checkpoint each; the 30-day retention bounds those instead.
