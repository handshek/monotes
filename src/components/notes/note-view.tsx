"use client";

import { useEffect, useState } from "react";
import dynamic from "next/dynamic";
import { useLiveQuery } from "dexie-react-hooks";
import { useConvex, useConvexAuth, useQuery } from "convex/react";
import { api } from "../../../convex/_generated/api";
import { getDB } from "@/lib/local-db";
import { hydrateCloudNote, markConnected } from "@/lib/collab/store";
import { openNote } from "@/lib/local-notes";
import { useCurrentOwner } from "@/lib/current-owner";
import { useUploadQueue } from "@/contexts/upload-queue-context";
import { noteTitle } from "@/lib/note-summary";
import NotesEditor from "./notes-editor";
import { preloadNotePreview } from "./note-preview";
import { useIdle } from "@/hooks/use-idle";
import { Alert, AlertAction, AlertDescription, AlertTitle } from "@/components/sodium/ui/alert";
import { Button } from "@/components/sodium/ui/button";

// Most notes aren't connected, so the collaborative editor loads when one opens, or once the page is idle.
// The preload below goes through the same loader, so it fetches the chunks this component uses (see note-preview).
const loadCollabEditor = () => import("./collab-note-editor");
const CollabNoteEditor = dynamic(loadCollabEditor, { ssr: false });

/*
 * Choose how to open a note. Ordinary scratch notes keep the local editor.
 * Notes connected for agents use the collaborative editor, which watches
 * the note itself, so nothing here stays subscribed to them. A note that is
 * only in the cloud is copied to this device, and a note connected on
 * another device switches over without losing local text. Only metadata is
 * watched; the text is fetched once when it is needed.
 */
export default function NoteView({ noteId }: { noteId: string }) {
  const convex = useConvex();
  const owner = useCurrentOwner();
  // A new note nothing has been typed into yet opens as an empty one, without asking the cloud for a copy.
  const row = useLiveQuery(async () => (owner ? openNote(noteId) : undefined), [noteId, owner]);
  // Another owner's copy reads as missing, and nothing may write over it.
  // Asked only while the note reads as missing, so it isn't asked again on every save.
  const missing = row === null;
  const elsewhere = useLiveQuery(
    async () => missing && !!(await getDB().notes.get(noteId)),
    [noteId, missing],
  );
  const { isAuthenticated } = useConvexAuth();
  const watch = isAuthenticated && row !== undefined && !row?.collab;
  const info = useQuery(api.collab.openInfo, watch ? { noteId } : "skip");
  const needsCopy = info?.status === "ok" && elsewhere === false && (row === null || (info.epoch !== null && !row?.collab));
  const queue = useUploadQueue();
  const cloudGone = info?.status === "deleted";
  const cloudMoved = info?.status === "ok" && info.epoch === null ? info.revision : null;
  const synced = !!row && !row.collab && row.cloudStatus !== "local";
  const seenRevision = row?.cloudRevision;
  const [attempt, setAttempt] = useState(0);
  // Which copy attempt failed. A new attempt, or another note, starts without the failure.
  const copyRun = needsCopy ? `${noteId}:${attempt}` : null;
  const [failedRun, setFailedRun] = useState<string | null>(null);
  const copyFailed = copyRun !== null && failedRun === copyRun;
  const tabTitle = row ? `${noteTitle(row.content)} · Monotes` : null;

  // Fetched while online, so the service worker has them when a connected note or the preview opens offline.
  const idle = useIdle();
  useEffect(() => {
    if (!idle) return;
    void loadCollabEditor();
    preloadNotePreview();
  }, [idle]);

  // The tab and browser history name the note; leaving it restores the app's name.
  useEffect(() => {
    if (!tabTitle) return;
    document.title = tabTitle;
  }, [tabTitle]);
  useEffect(() => () => {
    document.title = "Monotes";
  }, []);

  useEffect(() => {
    if (!copyRun) return;
    let cancelled = false;
    void (async () => {
      const cloud = await convex.query(api.collab.openContent, { noteId });
      if (!cloud) throw new Error("The cloud copy isn't available");
      if (cloud.epoch) await markConnected(noteId, cloud.epoch, cloud.content, cloud.updatedAt);
      else await hydrateCloudNote(noteId, cloud.content, cloud.updatedAt, cloud.revision);
    })().catch(() => {
      // Nothing was written. Show the failure rather than an empty note;
      // an existing local copy stays open in the meantime.
      if (!cancelled) setFailedRun(copyRun);
    });
    return () => {
      cancelled = true;
    };
  }, [copyRun, convex, noteId]);

  // Text comes only when the metadata says this device is behind.
  useEffect(() => {
    if (!synced) return;
    if (cloudGone) void queue.deletedInCloud(noteId);
    else if (cloudMoved !== null && (seenRevision === undefined || cloudMoved > seenRevision)) void queue.pull(noteId);
  }, [synced, cloudGone, cloudMoved, seenRevision, queue, noteId]);

  if (row === undefined) return null;
  // The page's only heading: the note's name, as the tab and the lists give it, for anyone who moves by headings.
  // Nothing shows: on screen the note's own first line is its title.
  const heading = <h1 className="sr-only">{noteTitle(row?.content)}</h1>;
  if (row?.collab) {
    return (
      <>
        {heading}
        <CollabNoteEditor
          key={row.collab.epoch}
          noteId={noteId}
          epoch={row.collab.epoch}
          lastEdited={row.updatedAt}
          fallbackText={row.content}
        />
      </>
    );
  }
  if (row === null && !elsewhere && isAuthenticated && (info === undefined || needsCopy)) {
    if (copyFailed) {
      return (
        <div className="py-12">
          <Alert status="fail">
            <AlertTitle>Cloud copy</AlertTitle>
            <AlertDescription>Monotes couldn’t open this note from your cloud account.</AlertDescription>
            <AlertAction>
              <Button size="sm" onClick={() => setAttempt((value) => value + 1)}>
                Try again
              </Button>
            </AlertAction>
          </Alert>
        </div>
      );
    }
    return (
      <p role="status" className="py-12 text-center type-body-sm text-text-2">
        Opening…
      </p>
    );
  }
  return (
    <>
      {heading}
      <NotesEditor key={owner} noteId={noteId} />
    </>
  );
}
