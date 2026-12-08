"use client";

import { noteFocusTarget } from "@/lib/editor-focus";
import {
  Dialog,
  DialogAction,
  DialogBody,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/sodium/ui/dialog";
import { toast } from "@/components/sodium/ui/toast";
import { useUploadQueue } from "@/contexts/upload-queue-context";

interface StopSyncDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  noteId: string;
}

/* Turns a Synced note back into a Local only one, deleting its cloud copy. */
export default function StopSyncDialog({ open, onOpenChange, noteId }: StopSyncDialogProps) {
  const queue = useUploadQueue();

  // The dialog stays pending while this runs and shows the rejection's message if it fails.
  const stop = async () => {
    await queue.stopSyncing(noteId);
    toast.success("Stopped syncing. This note is Local only.");
  };

  return (
    <Dialog role="alertdialog" open={open} onOpenChange={onOpenChange}>
      <DialogContent size="sm" finalFocus={noteFocusTarget}>
        <DialogHeader>
          <DialogTitle>Stop syncing this note?</DialogTitle>
        </DialogHeader>
        <DialogBody>
          <DialogDescription>
            The note stays on this device as Local only, and its copy in your cloud account is deleted.
          </DialogDescription>
          <ul className="flex max-w-measure list-disc flex-col gap-1 ps-5 pt-2 type-body-sm text-text-2">
            <li>Changes that haven’t uploaded yet stay here and aren’t sent.</li>
            <li>Your other devices keep their copy as Local only once they see the cloud copy is gone, and stop getting changes.</li>
            <li>You can sync it again from Local only at any time.</li>
          </ul>
        </DialogBody>
        <DialogFooter>
          <DialogClose>Keep syncing</DialogClose>
          <DialogAction variant="destructive" onAction={stop} pendingLabel="Stopping">
            Stop syncing
          </DialogAction>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
