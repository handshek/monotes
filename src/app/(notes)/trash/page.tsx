"use client";

import { useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { useConvexAuth, useMutation, useQuery } from "convex/react";
import { useLiveQuery } from "dexie-react-hooks";
import { api } from "../../../../convex/_generated/api";
import Navbar from "@/app/(notes)/navbar";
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
import { noteTitle } from "@/lib/note-summary";
import { eraseLocalNote, listLocalTrash, purgeLocalTrash, restoreLocalNote } from "@/lib/trash";

/* A deleted note in the Trash: Local only ones live on this device, the rest in the account. */
interface TrashEntry {
  id: string;
  title: string;
  place: "device" | "account" | "connected";
  deletedAt: number;
  purgeAt: number;
}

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
    if (!local || (asking && cloud === undefined)) return undefined;
    const fromDevice: TrashEntry[] = local.map((entry) => ({
      id: entry.id,
      title: noteTitle(entry.note.content),
      place: "device",
      deletedAt: entry.deletedAt,
      purgeAt: entry.purgeAt,
    }));
    const fromAccount: TrashEntry[] =
      cloud && cloud.account === owner
        ? cloud.notes
            .filter((note) => note.purgeAt > now)
            .map((note) => ({
              id: note.noteId,
              title: noteTitle(note.head),
              place: note.connected ? "connected" : "account",
              deletedAt: note.deletedAt,
              purgeAt: note.purgeAt,
            }))
        : [];
    return [...fromDevice, ...fromAccount].sort((a, b) => b.deletedAt - a.deletedAt);
  }, [local, cloud, asking, owner, now]);
  return { entries, signedIn: asking };
}

export default function TrashPage() {
  const router = useRouter();
  const { entries, signedIn } = useTrash();
  const restoreCloud = useMutation(api.deletion.restoreNote);
  const eraseCloud = useMutation(api.deletion.deleteForever);
  // The dialog keeps its last target while it closes, so the title doesn't empty mid-fade.
  const [erasing, setErasing] = useState<TrashEntry | null>(null);
  const [eraseOpen, setEraseOpen] = useState(false);

  useEffect(() => {
    void purgeLocalTrash();
  }, []);

  const restore = async (entry: TrashEntry) => {
    let restored: boolean;
    let connected = false;
    if (entry.place === "device") {
      restored = await restoreLocalNote(entry.id);
    } else {
      const result = await restoreCloud({ noteId: entry.id }).catch(() => null);
      restored = result?.status === "restored";
      connected = result?.status === "restored" && result.connected;
      if (result?.status === "signed_out") {
        toast.fail(`Your session has ended, so “${entry.title}” wasn’t restored. Sign in again to restore it.`);
        return;
      }
    }
    if (!restored) {
      toast.fail(`Couldn’t restore “${entry.title}”. Try again.`);
      return;
    }
    toast.success(`Restored “${entry.title}”.`, {
      description: connected ? "Agents need access granted again from the note’s Agent access menu." : undefined,
      action: { label: "Open", onClick: () => router.push(`/${entry.id}`) },
    });
  };

  // A refusal is thrown, so the dialog stays open and says why nothing was erased.
  const erase = async (entry: TrashEntry) => {
    if (entry.place === "device") {
      await eraseLocalNote(entry.id);
    } else {
      const result = await eraseCloud({ noteId: entry.id }).catch(() => {
        throw new Error(`Monotes couldn’t reach your account, so “${entry.title}” wasn’t erased. Try again.`);
      });
      if (result.status === "signed_out") {
        throw new Error(`Your session has ended, so “${entry.title}” wasn’t erased. Sign in again to erase it.`);
      }
    }
    toast(`Erased “${entry.title}”.`);
  };

  return (
    <div className="min-h-dvh bg-page p-2 text-text-1">
      <Navbar />
      <main className="flex">
        <section className="mx-auto flex w-full max-w-(--overlay-lg) flex-1 flex-col gap-6 px-4 py-16">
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
      <Dialog role="alertdialog" open={eraseOpen} onOpenChange={setEraseOpen}>
        <DialogContent size="sm">
          <DialogHeader>
            <DialogTitle className="break-words">Delete “{erasing?.title}” forever?</DialogTitle>
          </DialogHeader>
          <DialogBody>
            <DialogDescription>
              {erasing?.place === "device"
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
