"use client";

import { useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { useConvexAuth, useQuery } from "convex/react";
import { useLiveQuery } from "dexie-react-hooks";
import { api } from "../../../../convex/_generated/api";
import Navbar from "@/app/(notes)/navbar";
import PageThumbBar from "@/components/notes/page-thumb-bar";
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
import { Empty, EmptyDescription, EmptyHeader, EmptyIcon, EmptyTitle } from "@/components/sodium/ui/empty-state";
import { Frame, FrameBody } from "@/components/sodium/ui/frame";
import { Tag } from "@/components/sodium/ui/tag";
import { toast } from "@/components/sodium/ui/toast";
import { TrashCan } from "@/components/sodium/icon";
import { useCurrentOwner } from "@/lib/current-owner";
import { LOCAL_OWNER } from "@/lib/local-db";
import { listLocalTrash, purgeLocalTrash, trashEntries, type TrashEntry } from "@/lib/trash";
import { useNoteTrash } from "@/hooks/useNoteTrash";

const PLACE_LABEL = { device: "Local only", account: "Synced", connected: "Connected" } as const;

const date = (time: number) => new Date(time).toLocaleDateString(undefined, { day: "numeric", month: "short", year: "numeric" });

function useTrash() {
  const owner = useCurrentOwner();
  const { isAuthenticated } = useConvexAuth();
  const asking = isAuthenticated && !!owner && owner !== LOCAL_OWNER;
  const cloud = useQuery(api.deletion.listDeletedNotes, asking ? {} : "skip");
  const local = useLiveQuery(async () => (owner ? listLocalTrash(owner) : undefined), [owner]);
  // When the page opened: a note whose erasure date passed earlier is hidden even before the hourly job erases it.
  const [now] = useState(() => Date.now());
  const entries = useMemo(() => {
    if (!owner || !local || (asking && cloud === undefined)) return undefined;
    return trashEntries(owner, local, cloud, now);
  }, [local, cloud, asking, owner, now]);
  return { entries, signedIn: asking };
}

export default function TrashPage() {
  const router = useRouter();
  const { entries, signedIn } = useTrash();
  const trash = useNoteTrash();
  // The dialog keeps its last target while it closes, so the title doesn't empty mid-fade.
  const [erasing, setErasing] = useState<TrashEntry | null>(null);
  const [eraseOpen, setEraseOpen] = useState(false);

  useEffect(() => {
    void purgeLocalTrash();
  }, []);

  const restore = async (entry: TrashEntry) => {
    const result = await trash.restore(entry);
    if (result.status === "signed_out") {
      toast.fail(`Your session has ended, so “${entry.title}” wasn’t restored. Sign in again to restore it.`);
      return;
    }
    if (result.status === "failed") {
      toast.fail(`Couldn’t restore “${entry.title}”. Try again.`);
      return;
    }
    const description = [
      result.connected && "Agents need access granted again from the note’s Agent access menu.",
      entry.place !== "device" && result.keptText && "This device’s Kept text came back with it.",
    ].filter(Boolean);
    toast.success(entry.alsoInAccount ? `Restored this device’s copy of “${entry.title}” as a Local only note.` : `Restored “${entry.title}”.`, {
      description: description.length ? description.join(" ") : undefined,
      action: { label: "Open", onClick: () => router.push(`/${result.id}`) },
    });
  };

  // A refusal is thrown, so the dialog stays open and says why nothing was erased.
  const erase = async (entry: TrashEntry) => {
    await trash.erase(entry);
    toast(`Erased “${entry.title}”.`);
  };

  return (
    // On a phone the bar at the bottom takes the top bar's place (see page-thumb-bar).
    <div data-slot="app-page" className="min-h-dvh bg-page p-2 text-text-1">
      <Navbar />
      <main className="flex">
        <section data-slot="page-body" className="mx-auto flex w-full max-w-(--overlay-lg) flex-1 flex-col gap-6 px-4 py-16">
          <h1 className="type-title">Trash</h1>
          <p className="max-w-measure type-body-sm text-text-2">
            Deleted notes stay here for 30 days, then Monotes erases them.{" "}
            {signedIn
              ? "Restoring a Synced or connected note brings it back to your account with its history."
              : "Notes here are Local only and stay on this device."}
          </p>
          {entries === undefined ? null : entries.length === 0 ? (
            <Empty>
              <EmptyHeader>
                <EmptyIcon icon={TrashCan} />
                {/* Sodium sets an empty state's title as an h3; here it comes straight after the page's h1. */}
                <EmptyTitle role="heading" aria-level={2}>Trash is empty</EmptyTitle>
                <EmptyDescription>Notes you delete appear here for 30 days.</EmptyDescription>
              </EmptyHeader>
            </Empty>
          ) : (
            <Frame aria-label="Deleted notes">
              <FrameBody padding="none">
                <ul aria-label="Deleted notes">
                  {entries.map((entry) => (
                    <li
                      key={`${entry.place}-${entry.id}`}
                      className="rule-row flex flex-wrap items-start justify-between gap-3 p-inset"
                    >
                      <div className="flex min-w-0 flex-1 basis-64 flex-col gap-1">
                        <div className="truncate type-body-sm text-text-1">{entry.title}</div>
                        <div className="flex flex-wrap items-center gap-2 type-caption text-text-2">
                          <Tag size="sm" variant="outline">{PLACE_LABEL[entry.place]}</Tag>
                          <span>
                            Deleted {date(entry.deletedAt)} · erased {date(entry.purgeAt)}
                          </span>
                        </div>
                        {entry.alsoInAccount && (
                          <div className="type-caption text-text-2">This device’s copy, with its Kept text</div>
                        )}
                      </div>
                      <div data-slot="trash-actions" className="flex shrink-0 gap-2">
                        <Button size="sm" variant="secondary" onClick={() => void restore(entry)}>
                          Restore
                        </Button>
                        <Button
                          size="sm"
                          variant="ghost"
                          onClick={() => {
                            setErasing(entry);
                            setEraseOpen(true);
                          }}
                        >
                          Delete forever
                        </Button>
                      </div>
                    </li>
                  ))}
                </ul>
              </FrameBody>
            </Frame>
          )}
        </section>
      </main>
      <PageThumbBar />
      <Dialog role="alertdialog" open={eraseOpen} onOpenChange={setEraseOpen}>
        <DialogContent size="sm">
          <DialogHeader>
            <DialogTitle className="break-words">Delete “{erasing?.title}” forever?</DialogTitle>
          </DialogHeader>
          <DialogBody>
            <DialogDescription>
              {erasing?.alsoInAccount
                ? "Monotes erases this device’s copy and its Kept text now. The note in your account’s Trash isn’t affected. This can’t be undone."
                : erasing?.place === "device"
                ? "Monotes erases it from this device now, with any Kept text. This can’t be undone."
                : "Monotes erases it and its history from your account now. A device that already has a copy keeps it, as Local only. This can’t be undone."}
            </DialogDescription>
          </DialogBody>
          <DialogFooter>
            <DialogClose>Cancel</DialogClose>
            <DialogAction
              variant="destructive"
              onAction={() => {
                if (erasing) return erase(erasing);
              }}
            >
              Delete forever
            </DialogAction>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
