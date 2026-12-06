"use client";

import NotesSidebar from "@/components/notes/notes-sidebar";
import { SidebarProvider, SidebarInset } from "@/components/sidebar";
import { NoteSyncProvider } from "@/contexts/note-sync-context";
import { UploadQueueProvider } from "@/contexts/upload-queue-context";
import { LocalNotesOfferProvider } from "@/components/notes/local-notes-offer";
import { DistractionFreeProvider } from "@/contexts/distraction-free-context";
import { markReturningVisitor } from "@/lib/returning-visitor";
import { useEffect } from "react";

export default function NotesLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  // Anyone who has opened a note, made one or seen their list gets the list at `/` from now on.
  useEffect(() => {
    markReturningVisitor();
  }, []);

  return (
    <DistractionFreeProvider>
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
    </DistractionFreeProvider>
  );
}
