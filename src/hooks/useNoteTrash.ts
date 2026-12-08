"use client";

import { useCallback, useMemo } from "react";
import { useConvex } from "convex/react";
import { toast } from "@/components/sodium/ui/toast";
import { useUploadQueue } from "@/contexts/upload-queue-context";
import { convexAccountTrash, NoteTrash, type TrashedTo, type TrashTarget } from "@/lib/trash";

/* The Trash for notes on this device and in the signed-in account. */
export function useNoteTrash() {
  const convex = useConvex();
  const queue = useUploadQueue();
  return useMemo(() => new NoteTrash(convexAccountTrash(convex), queue), [convex, queue]);
}

/* Tell the person which Trash a note went to, with Undo that restores it from there. */
export function useTrashedToast(trash: NoteTrash) {
  return useCallback(
    (target: TrashTarget, trashedTo: TrashedTo) => {
      const { id, title } = target;
      if (trashedTo === "nowhere") {
        toast(`“${title}” was already deleted from your account.`, { id: `note-deleted-${id}` });
        return;
      }
      // A note in both Trashes comes back from the account's, which brings this device's Kept text with it.
      const from: TrashTarget = { ...target, place: trashedTo === "device" ? "device" : target.place };
      const undo = async () => {
        const { status } = await trash.restore(from);
        if (status === "restored") toast.success(`Restored “${title}”.`, { id: `note-deleted-${id}` });
        else toast.fail(`Couldn’t restore “${title}”. Find it in Trash.`, { id: `note-deleted-${id}` });
      };
      // A Synced note whose account copy was already gone waits in this device's Trash instead.
      const orphaned = trashedTo === "device" && target.place !== "device";
      toast(
        orphaned
          ? `Moved “${title}” to this device’s Trash. Its copy in your account was already deleted.`
          : trashedTo === "both"
            ? `Moved “${title}” to Trash. This device’s copy is there too, with its Kept text.`
            : `Moved “${title}” to Trash.`,
        { id: `note-deleted-${id}`, action: { label: "Undo", onClick: () => void undo() } },
      );
    },
    [trash],
  );
}
