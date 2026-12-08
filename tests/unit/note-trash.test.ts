// @vitest-environment jsdom
import "fake-indexeddb/auto";
import { beforeEach, describe, expect, it } from "vitest";
import { getDB, LOCAL_OWNER, type NoteContent, type TrashedNote } from "../../src/lib/local-db";
import {
  listLocalTrash,
  NoteTrash,
  notePlace,
  trashEntries,
  type AccountTrash,
  type AccountTrashList,
} from "../../src/lib/trash";

const A = "user_a";
const note = (id: string, fields: Partial<NoteContent> = {}): NoteContent => ({
  id,
  owner: A,
  content: `# ${id}\ntext`,
  updatedAt: 1,
  cloudStatus: "synced",
  ...fields,
});

/* The account's Trash, answering as the server would, or failing like a lost connection. */
class FakeAccountTrash implements AccountTrash {
  calls: string[] = [];
  answer: "ok" | "signed_out" | "unreachable" | "forbidden" | "missing" = "ok";
  connected = false;

  private async reply<T>(call: string, ok: T, missing: T): Promise<T | { status: "signed_out" }> {
    this.calls.push(call);
    if (this.answer === "unreachable") throw new Error("network");
    if (this.answer === "forbidden") throw new Error("[CONVEX M(collab:deleteCloudNote)] Server Error: Forbidden");
    if (this.answer === "signed_out") return { status: "signed_out" };
    return this.answer === "missing" ? missing : ok;
  }

  remove = (noteId: string) => this.reply(`remove ${noteId}`, { status: "deleted" as const }, { status: "missing" as const });
  restore = (noteId: string) =>
    this.reply(`restore ${noteId}`, { status: "restored" as const, connected: this.connected }, { status: "missing" as const });
  erase = (noteId: string) => this.reply(`erase ${noteId}`, { status: "erasing" as const }, { status: "missing" as const });
}

let account: FakeAccountTrash;
let online: boolean;
let deleting: string[];
let trash: NoteTrash;

beforeEach(async () => {
  const db = getDB();
  await Promise.all(db.tables.map((table) => table.clear()));
  account = new FakeAccountTrash();
  online = true;
  deleting = [];
  const uploads = {
    async deleteFromCloud<T>(noteId: string, remove: () => Promise<T>) {
      deleting.push(noteId);
      try {
        return await remove();
      } finally {
        deleting.splice(deleting.indexOf(noteId), 1);
      }
    },
  };
  trash = new NoteTrash(account, uploads, () => online);
});

describe("notePlace", () => {
  it("names where a note lives, which decides which Trash it goes to", () => {
    expect(notePlace(note("a", { cloudStatus: "local" }))).toBe("device");
    expect(notePlace(note("a"))).toBe("account");
    expect(notePlace(note("a", { collab: { epoch: "e1" } }))).toBe("connected");
  });

  it("reads a note this device doesn't hold as one only in the account", () => {
    expect(notePlace(null)).toBe("account");
    expect(notePlace(undefined)).toBe("account");
  });
});

describe("trashEntries", () => {
  const device: TrashedNote[] = [
    { id: "d", owner: A, note: note("d", { content: "# Groceries\nmilk" }), kept: [], deletedAt: 20, purgeAt: 1_000 },
  ];
  const cloud = (owner: string): AccountTrashList => ({
    account: owner,
    notes: [
      { noteId: "c", head: "Plan", deletedAt: 30, purgeAt: 1_000, connected: true },
      { noteId: "s", head: "", deletedAt: 10, purgeAt: 1_000, connected: false },
      { noteId: "gone", head: "past its window", deletedAt: 40, purgeAt: 50, connected: false },
    ],
  });

  it("lists this device's and the account's deleted notes, most recently deleted first", () => {
    expect(trashEntries(A, device, cloud(A), 100)).toEqual([
      { id: "c", title: "Plan", place: "connected", deletedAt: 30, purgeAt: 1_000 },
      { id: "d", title: "Groceries", place: "device", deletedAt: 20, purgeAt: 1_000 },
      { id: "s", title: "Untitled note", place: "account", deletedAt: 10, purgeAt: 1_000 },
    ]);
  });

  it("marks this device's copy of a note the account's Trash also holds", () => {
    const copy: TrashedNote = { ...device[0], id: "c", note: note("c", { content: "# Plan\nthis device" }), alsoInAccount: true };
    expect(trashEntries(A, [copy], cloud(A), 100).filter((entry) => entry.id === "c")).toEqual([
      { id: "c", title: "Plan", place: "connected", deletedAt: 30, purgeAt: 1_000 },
      { id: "c", title: "Plan", place: "device", deletedAt: 20, purgeAt: 1_000, alsoInAccount: true },
    ]);
  });

  it("never lists one account's Trash in another owner's space", () => {
    expect(trashEntries("user_b", device, cloud(A), 100).map((entry) => entry.id)).toEqual(["d"]);
    expect(trashEntries(LOCAL_OWNER, device, undefined, 100).map((entry) => entry.id)).toEqual(["d"]);
    expect(trashEntries(A, device, null, 100).map((entry) => entry.id)).toEqual(["d"]);
  });
});

describe("NoteTrash", () => {
  describe("moving a note to the Trash", () => {
    it("puts a Local only note in this device's Trash without asking the account", async () => {
      await getDB().notes.add(note("a", { cloudStatus: "local" }));
      await trash.moveToTrash({ id: "a", title: "a", place: "device" });
      expect(await getDB().notes.get("a")).toBeUndefined();
      expect((await listLocalTrash(A)).map((entry) => entry.id)).toEqual(["a"]);
      expect(account.calls).toEqual([]);
    });

    it("forgets a Synced note's copy on this device only once the account has it in its Trash", async () => {
      const db = getDB();
      await db.notes.add(note("a"));
      let heldDuringRemove: string[] = [];
      const remove = account.remove;
      account.remove = async (noteId) => {
        heldDuringRemove = [...deleting];
        expect(await db.notes.get("a")).toBeDefined();
        return remove(noteId);
      };

      await trash.moveToTrash({ id: "a", title: "a", place: "account", here: true });

      // The upload queue knows this deletion is this device's own, not one from elsewhere.
      expect(heldDuringRemove).toEqual(["a"]);
      expect(account.calls).toEqual(["remove a"]);
      expect(await db.notes.get("a")).toBeUndefined();
      expect(await listLocalTrash(A)).toEqual([]);
    });

    it("keeps this device's copy in its Trash when it holds Kept text the account's Trash lacks", async () => {
      const db = getDB();
      await db.notes.add(note("a", { content: "# Plan\nin the account", cloudRevision: 4 }));
      await db.recoveries.add({ noteId: "a", text: "kept", reason: "unmerged", createdAt: 1 });

      expect(await trash.moveToTrash({ id: "a", title: "Plan", place: "account", here: true })).toBe("both");

      expect(account.calls).toEqual(["remove a"]);
      expect(await db.notes.get("a")).toBeUndefined();
      expect(await db.recoveries.count()).toBe(0);
      const [entry] = await listLocalTrash(A);
      expect(entry).toMatchObject({ id: "a", owner: A, alsoInAccount: true, kept: [{ noteId: "a", text: "kept" }] });
      expect(entry.note).toMatchObject({ content: "# Plan\nin the account", cloudStatus: "local" });
      expect(entry.note.cloudRevision).toBeUndefined();
    });

    it("keeps this device's copy in its Trash when its text hadn't been uploaded yet", async () => {
      const db = getDB();
      await db.notes.add(note("a", { content: "# Plan\ntyped just now", cloudRevision: 4 }));
      await db.pendingUploads.put({ noteId: "a", clock: 2 });

      expect(await trash.moveToTrash({ id: "a", title: "Plan", place: "account", here: true })).toBe("both");

      expect(await db.pendingUploads.count()).toBe(0);
      const [entry] = await listLocalTrash(A);
      expect(entry.kept).toMatchObject([{ noteId: "a", text: "# Plan\ntyped just now", reason: "unsent" }]);
    });

    it("moves a Synced note whose account copy is already gone to this device's Trash, as a Local only note", async () => {
      const db = getDB();
      await db.notes.add(note("a", { content: "# Plan\nonly here", cloudRevision: 4 }));
      await db.recoveries.add({ noteId: "a", text: "kept", reason: "unmerged", createdAt: 1 });
      await db.pendingUploads.put({ noteId: "a", clock: 2 });
      account.answer = "missing";

      expect(await trash.moveToTrash({ id: "a", title: "Plan", place: "account", here: true })).toBe("device");

      expect(await db.notes.get("a")).toBeUndefined();
      expect(await db.pendingUploads.count()).toBe(0);
      const [entry] = await listLocalTrash(A);
      expect(entry).toMatchObject({ id: "a", owner: A, kept: [{ noteId: "a", text: "kept" }] });
      expect(entry.note).toMatchObject({ content: "# Plan\nonly here", cloudStatus: "local" });
      expect(entry.note.cloudRevision).toBeUndefined();

      // Undo puts it back as a Local only note, so it isn't uploaded into a tombstone.
      expect(await trash.restore({ id: "a", place: "device" })).toEqual({ status: "restored", id: "a", connected: false, keptText: true });
      expect(await db.notes.get("a")).toMatchObject({ content: "# Plan\nonly here", cloudStatus: "local" });
      expect(await db.recoveries.count()).toBe(1);
    });

    it("moves a connected note whose account copy is already gone to this device's Trash, keeping unsent text", async () => {
      const db = getDB();
      await db.notes.add(note("c", { content: "# Plan\nsent", collab: { epoch: "e1" } }));
      await db.collabClients.put({
        noteId: "c",
        clientId: "tab",
        epoch: "e1",
        version: 3,
        text: "# Plan\nsent",
        confirmedSeq: 0,
        unconfirmed: [{ seq: 1, changes: JSON.stringify([11, [0, " and unsent"]]) }],
        updatedAt: 1,
      });
      account.answer = "missing";

      expect(await trash.moveToTrash({ id: "c", title: "Plan", place: "connected", here: true })).toBe("device");

      expect(await db.notes.get("c")).toBeUndefined();
      expect(await db.collabClients.count()).toBe(0);
      const [entry] = await listLocalTrash(A);
      expect(entry.note.collab).toBeUndefined();
      expect(entry.note).toMatchObject({ content: "# Plan\nsent", cloudStatus: "local" });
      expect(entry.kept.map((kept) => kept.text)).toEqual(["# Plan\nsent and unsent"]);
    });

    it("says nothing was left to delete when neither this device nor the account holds the note", async () => {
      account.answer = "missing";
      expect(await trash.moveToTrash({ id: "a", title: "Plan", place: "account", here: false })).toBe("nowhere");
      expect(await listLocalTrash(A)).toEqual([]);
    });

    it("says a Synced note went to the account's Trash", async () => {
      await getDB().notes.add(note("a"));
      expect(await trash.moveToTrash({ id: "a", title: "Plan", place: "account", here: true })).toBe("account");
      expect(await trash.moveToTrash({ id: "b", title: "Plan", place: "account", here: false })).toBe("account");
    });

    it("refuses offline, before the account is asked, and keeps the note", async () => {
      await getDB().notes.add(note("a"));
      online = false;
      await expect(trash.moveToTrash({ id: "a", title: "Plan", place: "connected", here: true })).rejects.toThrow(
        "You’re offline, so “Plan” wasn’t deleted.",
      );
      expect(account.calls).toEqual([]);
      expect(await getDB().notes.get("a")).toBeDefined();
    });

    it("keeps the note when the account can't be reached", async () => {
      await getDB().notes.add(note("a"));
      account.answer = "unreachable";
      await expect(trash.moveToTrash({ id: "a", title: "Plan", place: "account", here: true })).rejects.toThrow(
        "Monotes couldn’t reach your account, so “Plan” wasn’t deleted. Try again.",
      );
      expect(await getDB().notes.get("a")).toBeDefined();
    });

    it("keeps the note when the account refuses with an error", async () => {
      await getDB().notes.add(note("a"));
      account.answer = "forbidden";
      await expect(trash.moveToTrash({ id: "a", title: "Plan", place: "account", here: true })).rejects.toThrow(
        "“Plan” wasn’t deleted",
      );
      expect(await getDB().notes.get("a")).toBeDefined();
      expect(await listLocalTrash(A)).toEqual([]);
    });

    it("keeps the note when the session has ended", async () => {
      await getDB().notes.add(note("a"));
      account.answer = "signed_out";
      await expect(trash.moveToTrash({ id: "a", title: "Plan", place: "account", here: true })).rejects.toThrow(
        "Your session has ended, so “Plan” wasn’t deleted.",
      );
      expect(await getDB().notes.get("a")).toBeDefined();
    });
  });

  describe("removing this device's copy of a note deleted elsewhere", () => {
    const deletedElsewhere = async () => {
      const db = getDB();
      await db.notes.add(note("c", { content: "# Plan\nsent", collab: { epoch: "e1" } }));
      // The open tab kept what it hadn't sent when it learned of the deletion.
      await db.recoveries.add({ noteId: "c", text: "# Plan\nsent and typed", reason: "deleted", createdAt: 1 });
      await db.collabClients.put({
        noteId: "c",
        clientId: "tab",
        epoch: "e1",
        version: 3,
        text: "# Plan\nsent",
        confirmedSeq: 0,
        unconfirmed: [{ seq: 1, changes: JSON.stringify([11, [0, " and unsent"]]) }],
        updatedAt: 1,
      });
    };

    it("moves the copy to this device's Trash when the account's copy is already erased", async () => {
      const db = getDB();
      await deletedElsewhere();
      account.answer = "missing";

      expect(await trash.removeDeletedCopy({ id: "c", title: "Plan" })).toBe("device");

      expect(account.calls).toEqual(["remove c"]);
      expect(await db.notes.get("c")).toBeUndefined();
      expect(await db.collabClients.count()).toBe(0);
      const [entry] = await listLocalTrash(A);
      expect(entry.note).toMatchObject({ content: "# Plan\nsent", cloudStatus: "local" });
      expect(entry.note.collab).toBeUndefined();
      expect(entry.kept.map((kept) => kept.text)).toEqual(["# Plan\nsent and typed", "# Plan\nsent and unsent"]);

      // Undo puts it back as a Local only note, with its Kept text.
      expect(await trash.restore({ id: "c", place: "device" })).toEqual({ status: "restored", id: "c", connected: false, keptText: true });
      expect(await db.notes.get("c")).toMatchObject({ content: "# Plan\nsent", cloudStatus: "local" });
      expect(await db.recoveries.count()).toBe(2);
    });

    it("forgets the copy when the note waits in the account's Trash and this device kept nothing", async () => {
      const db = getDB();
      await db.notes.add(note("c", { content: "# Plan\nsent", collab: { epoch: "e1" } }));

      expect(await trash.removeDeletedCopy({ id: "c", title: "Plan" })).toBe("account");

      expect(await db.notes.get("c")).toBeUndefined();
      expect(await listLocalTrash(A)).toEqual([]);
    });

    it("keeps the copy's Kept text and unsent text in this device's Trash when the note waits in the account's", async () => {
      const db = getDB();
      await deletedElsewhere();

      expect(await trash.removeDeletedCopy({ id: "c", title: "Plan" })).toBe("both");

      expect(await db.notes.get("c")).toBeUndefined();
      expect(await db.collabClients.count()).toBe(0);
      expect(await db.recoveries.count()).toBe(0);
      const [entry] = await listLocalTrash(A);
      expect(entry).toMatchObject({ id: "c", alsoInAccount: true });
      expect(entry.note.collab).toBeUndefined();
      expect(entry.kept.map((kept) => kept.text)).toEqual(["# Plan\nsent and typed", "# Plan\nsent and unsent"]);
    });

    it("keeps unsent text that matches the copy's own text, since the account never received it", async () => {
      const db = getDB();
      await db.notes.add(note("c", { content: "# Plan\nsent and unsent", collab: { epoch: "e1" } }));
      await db.collabClients.put({
        noteId: "c",
        clientId: "tab",
        epoch: "e1",
        version: 3,
        text: "# Plan\nsent",
        confirmedSeq: 0,
        unconfirmed: [{ seq: 1, changes: JSON.stringify([11, [0, " and unsent"]]) }],
        updatedAt: 1,
      });

      expect(await trash.removeDeletedCopy({ id: "c", title: "Plan" })).toBe("both");

      const [entry] = await listLocalTrash(A);
      expect(entry.kept).toMatchObject([{ noteId: "c", text: "# Plan\nsent and unsent", reason: "unsent" }]);
    });

    it("keeps the copy offline, before the account is asked", async () => {
      await deletedElsewhere();
      online = false;
      await expect(trash.removeDeletedCopy({ id: "c", title: "Plan" })).rejects.toThrow(
        "You’re offline, so “Plan” stays on this device.",
      );
      expect(account.calls).toEqual([]);
      expect(await getDB().notes.get("c")).toBeDefined();
    });

    it("keeps the copy when the account can't be reached, refuses or the session has ended", async () => {
      await deletedElsewhere();
      for (const answer of ["unreachable", "forbidden"] as const) {
        account.answer = answer;
        await expect(trash.removeDeletedCopy({ id: "c", title: "Plan" })).rejects.toThrow(
          "Monotes couldn’t reach your account, so “Plan” stays on this device. Try again.",
        );
      }
      account.answer = "signed_out";
      await expect(trash.removeDeletedCopy({ id: "c", title: "Plan" })).rejects.toThrow(
        "Your session has ended, so “Plan” stays on this device.",
      );
      expect(await getDB().notes.get("c")).toBeDefined();
      expect(await getDB().recoveries.count()).toBe(1);
      expect(await listLocalTrash(A)).toEqual([]);
    });
  });

  describe("restoring a note", () => {
    it("puts a Local only note back from this device's Trash", async () => {
      await getDB().notes.add(note("a", { cloudStatus: "local" }));
      await trash.moveToTrash({ id: "a", title: "a", place: "device" });
      expect(await trash.restore({ id: "a", place: "device" })).toEqual({ status: "restored", id: "a", connected: false, keptText: false });
      expect(await getDB().notes.get("a")).toBeDefined();
      expect(await trash.restore({ id: "a", place: "device" })).toEqual({ status: "failed" });
    });

    it("says whether a note restored in the account comes back connected", async () => {
      account.connected = true;
      expect(await trash.restore({ id: "c", place: "connected" })).toEqual({
        status: "restored",
        id: "c",
        connected: true,
        keptText: false,
      });
      expect(account.calls).toEqual(["restore c"]);
    });

    it("brings this device's Kept text back with a note restored from the account's Trash", async () => {
      const db = getDB();
      await db.notes.add(note("c", { content: "# Plan\nsent", collab: { epoch: "e1" } }));
      await db.recoveries.add({ noteId: "c", text: "# Plan\nsent and typed", reason: "deleted", createdAt: 1 });
      await trash.removeDeletedCopy({ id: "c", title: "Plan" });
      account.connected = true;

      expect(await trash.restore({ id: "c", place: "connected" })).toEqual({
        status: "restored",
        id: "c",
        connected: true,
        keptText: true,
      });

      // The copy's Kept text waits for the note to open on this device; its Trash entry is gone.
      expect(await listLocalTrash(A)).toEqual([]);
      expect(await db.recoveries.where("noteId").equals("c").toArray()).toMatchObject([
        { noteId: "c", text: "# Plan\nsent and typed", reason: "deleted" },
      ]);
    });

    it("leaves this device's copy in its Trash when the account can't restore the note", async () => {
      const db = getDB();
      await db.notes.add(note("a"));
      await db.recoveries.add({ noteId: "a", text: "kept", reason: "unmerged", createdAt: 1 });
      await trash.moveToTrash({ id: "a", title: "Plan", place: "account", here: true });
      account.answer = "missing";

      expect(await trash.restore({ id: "a", place: "account" })).toEqual({ status: "failed" });
      expect((await listLocalTrash(A)).map((entry) => entry.id)).toEqual(["a"]);
      expect(await db.recoveries.count()).toBe(0);
    });

    it("restores this device's copy as a separate Local only note, so it never hides the account's note", async () => {
      const db = getDB();
      await db.notes.add(note("a", { content: "# Plan\nthis device" }));
      await db.recoveries.add({ noteId: "a", text: "kept", reason: "unmerged", createdAt: 1 });
      await trash.moveToTrash({ id: "a", title: "Plan", place: "account", here: true });

      const result = await trash.restore({ id: "a", place: "device" });

      expect(result).toMatchObject({ status: "restored", connected: false, keptText: true });
      const id = result.status === "restored" ? result.id : "";
      expect(id).not.toBe("a");
      expect(await db.notes.get("a")).toBeUndefined();
      expect(await db.notes.get(id)).toMatchObject({ id, owner: A, content: "# Plan\nthis device", cloudStatus: "local" });
      expect(await db.recoveries.toArray()).toMatchObject([{ noteId: id, text: "kept" }]);
      expect(await listLocalTrash(A)).toEqual([]);
    });

    it("tells an ended session apart from any other failure", async () => {
      account.answer = "signed_out";
      expect(await trash.restore({ id: "a", place: "account" })).toEqual({ status: "signed_out" });
      account.answer = "unreachable";
      expect(await trash.restore({ id: "a", place: "account" })).toEqual({ status: "failed" });
      account.answer = "missing";
      expect(await trash.restore({ id: "a", place: "account" })).toEqual({ status: "failed" });
    });
  });

  describe("erasing a note", () => {
    it("erases a Local only note from this device's Trash", async () => {
      await getDB().notes.add(note("a", { cloudStatus: "local" }));
      await trash.moveToTrash({ id: "a", title: "a", place: "device" });
      await trash.erase({ id: "a", title: "a", place: "device" });
      expect(await listLocalTrash(A)).toEqual([]);
      expect(account.calls).toEqual([]);
    });

    it("asks the account to erase a Synced or connected note", async () => {
      await trash.erase({ id: "a", title: "Plan", place: "account" });
      expect(account.calls).toEqual(["erase a"]);
    });

    it("says why nothing was erased", async () => {
      account.answer = "unreachable";
      await expect(trash.erase({ id: "a", title: "Plan", place: "account" })).rejects.toThrow(
        "Monotes couldn’t reach your account, so “Plan” wasn’t erased. Try again.",
      );
      account.answer = "signed_out";
      await expect(trash.erase({ id: "a", title: "Plan", place: "account" })).rejects.toThrow(
        "Your session has ended, so “Plan” wasn’t erased.",
      );
    });
  });
});
