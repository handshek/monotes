"use client";

import NotesSidebar from "@/components/notes/notes-sidebar";
import { SidebarProvider, SidebarInset } from "@/components/sidebar";
import { NoteSyncProvider } from "@/contexts/note-sync-context";
import { UploadQueueProvider } from "@/contexts/upload-queue-context";
import { LocalNotesOfferProvider } from "@/components/notes/local-notes-offer";
import { QuietChromeProvider } from "@/contexts/quiet-chrome-context";
import { markReturningVisitor } from "@/lib/returning-visitor";
import { useEffect } from "react";
import { usePrototypeParams } from "@/components/notes/prototype/variants";

export default function NotesLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  // Anyone who has opened a note, made one or seen their list gets the list at `/` from now on.
  useEffect(() => {
    markReturningVisitor();
  }, []);

  // PROTOTYPE: reads ?hud= and ?actions= on any notes page, /new included, before it redirects to the note.
  usePrototypeParams();

  return (
    <QuietChromeProvider>
      <UploadQueueProvider>
        <NoteSyncProvider>
          <LocalNotesOfferProvider>
            <SidebarProvider>
              <NotesSidebar />
              <SidebarInset>{children}</SidebarInset>
            </SidebarProvider>
          </LocalNotesOfferProvider>
        </NoteSyncProvider>
      </UploadQueueProvider>
    </QuietChromeProvider>
  );
}
