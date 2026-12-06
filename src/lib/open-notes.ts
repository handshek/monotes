/*
 * Which notes some tab on this device has open, through Web Locks: every open
 * note holds a shared lock, so an exclusive one is free only when no tab has
 * it open. Without Web Locks no note ever counts as closed everywhere.
 */
const lockName = (slug: string) => `monotes-open-note:${slug}`;
const lockManager = () => (typeof navigator === "undefined" ? undefined : navigator.locks);

/*
 * Hold the note open. `onHeld` runs once the hold is in place, never after
 * release. The release resolves once other tabs can see the note closed.
 */
export function holdOpen(slug: string, onHeld: () => void): () => Promise<void> {
  const locks = lockManager();
  if (!locks) {
    onHeld();
    return async () => {};
  }
  let released = false;
  let started = false;
  const start = () => {
    if (released || started) return;
    started = true;
    onHeld();
  };
  let release = () => {};
  const until = new Promise<void>((resolve) => { release = resolve; });
  const held = locks
    .request(lockName(slug), { mode: "shared" }, async () => {
      start();
      await until;
    })
    // The note still opens; it just can't be seen as open by other tabs.
    .then(() => {}, start);
  return () => {
    released = true;
    release();
    return held;
  };
}

/* Run `task` only while no tab has the note open; otherwise resolve to false. */
export async function whileClosedEverywhere(slug: string, task: () => Promise<boolean>): Promise<boolean> {
  const locks = lockManager();
  if (!locks) return false;
  return locks.request(lockName(slug), { mode: "exclusive", ifAvailable: true }, async (lock) => (lock ? task() : false));
}
