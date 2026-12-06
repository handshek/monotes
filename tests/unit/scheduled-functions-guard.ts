/*
 * convex-test runs a scheduled function on a real setTimeout. One still
 * waiting when its test ends fires during a later test, outside any
 * transaction, and fails that unrelated test with "Write outside of
 * transaction". So scheduling on a real timer fails the test that schedules.
 */
const realSetTimeout = globalThis.setTimeout;

globalThis.setTimeout = ((...args: Parameters<typeof setTimeout>) => {
  const caller = new Error().stack?.split("\n")[2] ?? "";
  if (caller.includes("/convex-test/dist/")) {
    throw new Error(
      "A Convex function scheduled work on a real timer, where it would run after the test ends. " +
        'Call vi.useFakeTimers({ toFake: ["setTimeout"] }) before it, ' +
        "and t.finishAllScheduledFunctions(vi.runAllTimers) if the test needs the work done.",
    );
  }
  return realSetTimeout(...args);
}) as typeof setTimeout;
