/*
 * Whether the browser may clear this site's storage on its own when the
 * device runs low on space. Persistent storage is cleared only by the person.
 */
export type StoragePersistence = "persistent" | "best-effort" | "unavailable";

const ASKED_KEY = "monotes-storage-persist-asked";

function storageManager(): StorageManager | null {
  return typeof navigator !== "undefined" && typeof navigator.storage?.persist === "function" ? navigator.storage : null;
}

export async function readStoragePersistence(): Promise<StoragePersistence> {
  const storage = storageManager();
  if (!storage) return "unavailable";
  try {
    return (await storage.persisted()) ? "persistent" : "best-effort";
  } catch {
    return "unavailable";
  }
}

async function requestStoragePersistence(): Promise<StoragePersistence> {
  const storage = storageManager();
  if (!storage) return "unavailable";
  try {
    return (await storage.persist()) ? "persistent" : "best-effort";
  } catch {
    return "unavailable";
  }
}

let askedThisTab = false;

/*
 * Ask once per device, once there is a note worth keeping. Chrome and Safari
 * decide silently; Firefox shows a prompt, so it must never come back.
 */
export async function requestStoragePersistenceOnce(): Promise<void> {
  if (askedThisTab) return;
  askedThisTab = true;
  try {
    if (localStorage.getItem(ASKED_KEY)) return;
    localStorage.setItem(ASKED_KEY, "1");
  } catch {
    // Without local storage the tab flag still stops a second ask.
  }
  if ((await readStoragePersistence()) === "best-effort") await requestStoragePersistence();
}
