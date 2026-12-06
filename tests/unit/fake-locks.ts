type Mode = LockMode;
type Callback = (lock: Lock | null) => unknown;

/* An in-memory Web Locks manager shared by every "tab" in one test. */
export class FakeLocks {
  private held = new Map<string, Mode[]>();
  private waiting = new Map<string, { mode: Mode; grant: () => void }[]>();

  private grantable(name: string, mode: Mode) {
    const held = this.held.get(name) ?? [];
    return mode === "shared" ? held.every((m) => m === "shared") : held.length === 0;
  }

  private take(name: string, mode: Mode) {
    this.held.set(name, [...(this.held.get(name) ?? []), mode]);
  }

  private give(name: string, mode: Mode) {
    const held = this.held.get(name) ?? [];
    held.splice(held.indexOf(mode), 1);
    const queue = this.waiting.get(name) ?? [];
    while (queue.length && this.grantable(name, queue[0].mode)) {
      const next = queue.shift()!;
      this.take(name, next.mode);
      next.grant();
    }
  }

  request = async (name: string, options: LockOptions | Callback, maybeCallback?: Callback) => {
    await null;
    const callback = typeof options === "function" ? options : maybeCallback!;
    const { mode = "exclusive", ifAvailable = false } = typeof options === "function" ? {} : options;
    const queue = this.waiting.get(name) ?? [];
    this.waiting.set(name, queue);
    const free = queue.length === 0 && this.grantable(name, mode);
    if (!free && ifAvailable) return callback(null);
    if (free) this.take(name, mode);
    else await new Promise<void>((grant) => queue.push({ mode, grant }));
    try {
      return await callback({ name, mode } as Lock);
    } finally {
      this.give(name, mode);
    }
  };

  install() {
    Object.defineProperty(navigator, "locks", { value: this, configurable: true });
  }

  static uninstall() {
    Object.defineProperty(navigator, "locks", { value: undefined, configurable: true });
  }
}
