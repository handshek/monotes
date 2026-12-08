"use client";

import NotesSidebar from "@/components/notes/notes-sidebar";
import { SidebarProvider, SidebarInset } from "@/components/sidebar";
import { NoteSyncProvider } from "@/contexts/note-sync-context";
import { UploadQueueProvider } from "@/contexts/upload-queue-context";
import { LocalNotesOfferProvider } from "@/components/notes/local-notes-offer";
import { QuietChromeProvider } from "@/contexts/quiet-chrome-context";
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
    <QuietChromeProvider>
      <UploadQueueProvider>
        <NoteSyncProvider>
          <LocalNotesOfferProvider>
            <SidebarProvider>
              {/* The sidebar comes first and holds two stops per note, so the first Tab offers a way past it.
                  It shows only while it has keyboard focus. */}
              <a
                href="#content"
                className="sr-only type-label text-text-1 focus-visible:not-sr-only focus-visible:fixed focus-visible:start-2 focus-visible:top-2 focus-visible:z-(--z-overlay) focus-visible:border focus-visible:border-line focus-visible:bg-panel focus-visible:px-3 focus-visible:py-2 focus-visible:focus-ring"
              >
                Skip to content
              </a>
              <NotesSidebar />
              <SidebarInset id="content" tabIndex={-1}>
                {children}
              </SidebarInset>
            </SidebarProvider>
          </LocalNotesOfferProvider>
        </NoteSyncProvider>
      </UploadQueueProvider>
    </QuietChromeProvider>
  );
}
