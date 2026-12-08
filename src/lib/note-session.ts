import { liveQuery } from "dexie";
import { discardEmptyNote, openNote, saveNote } from "@/lib/local-notes";
import { holdOpen, whileClosedEverywhere } from "@/lib/open-notes";
import { requestStoragePersistenceOnce } from "@/lib/storage-persistence";
import type { LocalRevision, NoteContent } from "@/lib/local-db";
import {
  clearPendingDraft,
  compareNoteRevisions,
  createDraft,
  readPendingDraft,
  writePendingDraft,
  type NoteDraft,
} from "@/lib/local-drafts";

const SAVE_ERROR = "Changes aren’t saved to this device. Keep this tab open and try saving again.";
const LOAD_ERROR = "Couldn’t load this note. Reload to try again.";

/* The device storage one open note needs. */
export interface NoteStore {
  /*
   * Watch the note while this tab holds it open. Stopping the watch keeps the
   * hold and returns its release, which resolves once other tabs see it closed.
   */
  observe(slug: string, onNote: (note: NoteContent | null) => void, onError: () => void): () => () => Promise<void>;
  save(draft: NoteDraft): Promise<NoteContent | null>;
  /* Delete the note if it holds nothing and no tab has it open. */
  discardIfEmpty(slug: string): Promise<boolean>;
}

export const deviceNoteStore: NoteStore = {
  observe(slug, onNote, onError) {
    let subscription: { unsubscribe(): void } | undefined;
    const release = holdOpen(slug, () => {
      subscription = liveQuery(async () => {
        try {
          return { note: await openNote(slug) };
        } catch {
          return null;
        }
      }).subscribe((result) => (result ? onNote(result.note) : onError()));
    });
    return () => {
      subscription?.unsubscribe();
      return release;
    };
  },
  async save(draft) {
    const saved = await saveNote(draft);
    // The first note with text is the first thing a cleared site would lose.
    if (saved?.content.trim()) void requestStoragePersistenceOnce();
    return saved;
  },
  discardIfEmpty: (slug) => whileClosedEverywhere(slug, () => discardEmptyNote(slug)),
};

export interface NoteSnapshot {
  note: NoteContent | null | undefined;
  isLoading: boolean;
  isSaving: boolean;
  saveError: string | null;
  replacedRevision: LocalRevision | null;
  loadError: string | null;
}

/*
 * One open ordinary note: the text typed so far, whether it has reached this
 * device, and what happens when another tab's write gets there first. Knows
 * nothing about React or the cloud; useLocalNote binds it to the editor.
 */
export class NoteSession {
  private stored: NoteContent | null | undefined = undefined;
  private optimistic: NoteContent | null = null;
  private pending: NoteDraft | null = null;
  private isSaving = false;
  private saveError: string | null = null;
  private replacedRevision: LocalRevision | null = null;
  private loadError: string | null = null;
  private recovered = false;
  private listeners = new Set<() => void>();
  private snapshot: NoteSnapshot = { note: undefined, isLoading: true, isSaving: false, saveError: null, replacedRevision: null, loadError: null };

  constructor(readonly slug: string, private store: NoteStore = deviceNoteStore) {}

  open = () => {
    const stop = this.store.observe(this.slug, this.observe, this.failLoad);
    return () => void this.close(stop());
  };

  subscribe = (listener: () => void) => {
    this.listeners.add(listener);
    return () => { this.listeners.delete(listener); };
  };

  getSnapshot = () => this.snapshot;

  setMarkdown = (content: string) => {
    const current = this.currentNote();
    if (!current || current.content === content) return;
    const draft = createDraft(current, content);
    this.pending = draft;
    this.optimistic = { ...current, ...draft };
    this.isSaving = true;
    this.saveError = null;
    writePendingDraft(draft);
    this.publish();
    void this.persist(draft).catch(() => {});
  };

  saveNow = async () => {
    if (!this.currentNote()) throw new Error("Note is unavailable");
    let pending = this.pending;
    let result: "saved" | "updated" = "saved";
    while (pending) {
      this.isSaving = true;
      this.publish();
      const saved = await this.persist(pending);
      if (!saved) throw new Error("This note was deleted");
      result = saved.content === pending.content ? "saved" : "updated";
      pending = this.pending;
    }
    return result;
  };

  /*
   * Leaving a note that holds nothing deletes it. The hold on the note lasts
   * until this tab's last typing is on the device, so no other tab can delete
   * the note under a save still in flight. A save that fails keeps the hold
   * for the life of the page: the note stays, with the typing in this tab.
   */
  private async close(release: () => Promise<void>) {
    try {
      for (let draft = this.pending; draft; draft = this.pending) {
        await this.persist(draft);
        if (this.pending === draft) break;
      }
    } catch {
      return;
    }
    const empty = !this.pending && this.currentNote()?.content === "";
    await release();
    if (!empty) return;
    try {
      await this.store.discardIfEmpty(this.slug);
    } catch {
      // The note stays; an empty note is harmless.
    }
  }

  private currentNote() {
    const { stored, optimistic } = this;
    if (stored === null) return null;
    return optimistic && (!stored || compareNoteRevisions(optimistic, stored) > 0) ? optimistic : stored;
  }

  /*
   * The one decision about a draft: it is finished once the row is gone or at
   * least as new. If that row holds other text, another tab won.
   */
  private settle(draft: NoteDraft, row: NoteContent | null) {
    if (row && compareNoteRevisions(row, draft) < 0) return false;
    clearPendingDraft(draft);
    if (row && row.content !== draft.content) this.replacedRevision = draft.localRevision;
    return true;
  }

  private settlePending(row: NoteContent | null) {
    if (!this.pending || !this.settle(this.pending, row)) return false;
    this.pending = null;
    this.isSaving = false;
    this.saveError = null;
    return true;
  }

  private observe = (stored: NoteContent | null) => {
    this.stored = stored;
    this.loadError = null;
    if (!this.recovered) {
      this.recovered = true;
      this.recoverDraft(stored);
    }
    this.settlePending(stored);
    if (!stored) this.optimistic = null;
    this.publish();
  };

  private failLoad = () => {
    this.loadError = LOAD_ERROR;
    this.publish();
  };

  /* A draft left in this tab's session by a reload that beat the write. */
  private recoverDraft(stored: NoteContent | null) {
    const recovered = readPendingDraft(this.slug);
    if (!recovered) return;
    // The note is gone. If it was deleted for holding nothing before this
    // typing landed, saving brings it back; if the person deleted it, the
    // typing goes with it.
    if (!stored) {
      void this.store.save(recovered).then(() => clearPendingDraft(recovered), () => {});
      return;
    }
    if (this.settle(recovered, stored)) return;
    if (this.pending && compareNoteRevisions(this.pending, recovered) >= 0) return;
    this.pending = recovered;
    this.optimistic = { ...stored, ...recovered };
    this.isSaving = true;
    void this.persist(recovered).catch(() => {});
  }

  private async persist(draft: NoteDraft) {
    try {
      const saved = await this.store.save(draft);
      clearPendingDraft(draft);
      if (this.settlePending(saved)) {
        this.optimistic = saved;
        this.publish();
      }
      return saved;
    } catch (error) {
      if (this.pending && compareNoteRevisions(this.pending, draft) === 0) {
        this.isSaving = false;
        this.saveError = SAVE_ERROR;
        this.publish();
      }
      throw error;
    }
  }

  /*
   * Tells the editor only when something it shows changed. A keystroke publishes as it is typed, as its save lands
   * and as the database reports the save back; the last of those usually repeats the one before.
   */
  private publish() {
    const previous = this.snapshot;
    const current = this.currentNote();
    const note = sameNote(previous.note, current) ? previous.note : current;
    const next: NoteSnapshot = {
      note,
      isLoading: note === undefined && !this.loadError,
      isSaving: this.isSaving,
      saveError: this.saveError,
      replacedRevision: this.replacedRevision,
      loadError: this.loadError,
    };
    const keys = Object.keys(next) as (keyof NoteSnapshot)[];
    if (keys.every((key) => Object.is(next[key], previous[key]))) return;
    this.snapshot = next;
    for (const listener of this.listeners) listener();
  }
}

/* Whether two copies of a note hold the same values, so the older copy can stand in for the newer. */
function sameNote(a: NoteContent | null | undefined, b: NoteContent | null | undefined): boolean {
  if (a === b) return true;
  if (!a || !b) return false;
  const keys = new Set([...Object.keys(a), ...Object.keys(b)] as (keyof NoteContent)[]);
  for (const key of keys) {
    const x = a[key];
    const y = b[key];
    if (Object.is(x, y)) continue;
    // localRevision and collab are flat records of primitives.
    if (!x || !y || typeof x !== "object" || typeof y !== "object") return false;
    const left: Record<string, unknown> = { ...x };
    const right: Record<string, unknown> = { ...y };
    for (const field of new Set([...Object.keys(left), ...Object.keys(right)])) {
      if (!Object.is(left[field], right[field])) return false;
    }
  }
  return true;
}
