/*
 * Notes live in this browser's IndexedDB, which the server can't read. This
 * cookie tells the server that the browser has used the app, so `/` can show
 * the note list straight away instead of the landing page.
 */
export const RETURNING_COOKIE = "monotes-returning";

const ONE_YEAR = 60 * 60 * 24 * 365;

/* Returns whether the cookie stuck; a browser that blocks cookies drops it. */
export function markReturningVisitor(): boolean {
  document.cookie = `${RETURNING_COOKIE}=1; path=/; max-age=${ONE_YEAR}; samesite=lax`;
  return document.cookie.split("; ").some((cookie) => cookie.startsWith(`${RETURNING_COOKIE}=`));
}

/*
 * Whether this browser holds notes from before the cookie existed. It opens
 * the database only if it already exists, because opening a missing one
 * creates it empty.
 */
export async function hasStoredNotes(): Promise<boolean> {
  if (typeof indexedDB === "undefined" || !indexedDB.databases) return false;
  const databases = await indexedDB.databases();
  if (!databases.some((database) => database.name === "monotes-db")) return false;
  return new Promise((resolve) => {
    const request = indexedDB.open("monotes-db");
    request.onerror = () => resolve(false);
    request.onsuccess = () => {
      const db = request.result;
      if (!db.objectStoreNames.contains("notes")) {
        db.close();
        resolve(false);
        return;
      }
      const count = db.transaction("notes", "readonly").objectStore("notes").count();
      count.onsuccess = () => {
        db.close();
        resolve(count.result > 0);
      };
      count.onerror = () => {
        db.close();
        resolve(false);
      };
    };
  });
}
