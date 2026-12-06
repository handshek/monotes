"use client";

import { useState } from "react";
import { Button } from "@/components/sodium/ui/button";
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

/*
 * Ends live editing for a connected note: agents lose access and the note
 * becomes an ordinary Synced note. `stop` rejects with a message to show.
 */
export default function StopLiveEditing({ stop }: { stop: () => Promise<void> }) {
  const [open, setOpen] = useState(false);

  const confirm = async () => {
    await stop();
    toast.success("Live editing stopped. This note is Synced.");
  };

  return (
    <section className="flex flex-col gap-2 border-t border-line-faint pt-5" aria-label="Stop live editing">
      <h3 className="type-label-sm text-text-2">Stop live editing</h3>
      <p className="max-w-measure type-body-sm text-text-2">
        Remove every agent’s access and make this an ordinary Synced note again.
      </p>
      <Button className="self-start" variant="secondary" size="sm" onClick={() => setOpen(true)} aria-haspopup="dialog">
        Stop live editing
      </Button>
      <Dialog role="alertdialog" open={open} onOpenChange={setOpen}>
        <DialogContent size="sm">
          <DialogHeader>
            <DialogTitle>Stop live editing?</DialogTitle>
          </DialogHeader>
          <DialogBody>
            <DialogDescription>
              Agents lose access to this note at once, and it stays in your cloud account as a Synced note with its
              current text.
            </DialogDescription>
            <ul className="flex max-w-measure list-disc flex-col gap-1 ps-5 pt-2 type-body-sm text-text-2">
              <li>Agent edits sent after this are refused.</li>
              <li>The note’s saved versions and change history are deleted.</li>
              <li>Your other devices switch to the ordinary editor when they next reach the note.</li>
              <li>You can connect it for agents again later.</li>
            </ul>
          </DialogBody>
          <DialogFooter>
            <DialogClose>Keep live editing</DialogClose>
            <DialogAction variant="destructive" onAction={confirm} pendingLabel="Stopping">
              Stop live editing
            </DialogAction>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </section>
  );
}
