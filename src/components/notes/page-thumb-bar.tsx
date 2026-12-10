"use client";

/*
 * The app's chrome on a phone on a page that isn't a note: the note list, Trash and Agent access. The same bar as a
 * note's (note-thumb-bar), with what applies away from a note: the sidebar at the start and New note at the end, where
 * a note's bar has them, so a thumb finds them in the same place on every page. Settings and Theme are at the
 * sidebar's foot on a phone, as they are from a note.
 *
 * A note's bar sticks to the end of the note's column. These pages have no such column, so this one is fixed to the
 * bottom of the window, beside the docked sidebar as the top bar is, and the page keeps room for it (globals.css).
 *
 * Rendered on every screen and shown only on a phone, by globals.css, so the layout is right before hydration.
 */
import { useRef } from "react";
import { Button } from "@/components/sodium/ui/button";
import { Icon, Add, SidebarToggle } from "@/components/sodium/icon";
import { toast } from "@/components/sodium/ui/toast";
import { useSidebar } from "@/components/sidebar";
import { useOpenNewNote } from "@/hooks/use-open-new-note";
import { useKeyboardInset } from "@/hooks/use-keyboard-inset";
import { usePhoneChrome } from "@/lib/phone-chrome";
import { cn } from "@/lib/sodium/utils";

export default function PageThumbBar() {
  const { toggleSidebar, isMobile, open } = useSidebar();
  const openNewNote = useOpenNewNote();
  const bar = useRef<HTMLDivElement>(null);
  // A field on the page (the note list's search) brings up the keyboard too.
  useKeyboardInset(bar, usePhoneChrome());

  const onCreateNew = async () => {
    if (!(await openNewNote())) toast.fail("Could not create note. Please try again.");
  };

  return (
    <div
      ref={bar}
      data-slot="page-bar"
      role="toolbar"
      aria-label="Note actions"
      className={cn(
        "fixed end-0 bottom-0 z-(--z-raised) items-center border-t border-line bg-panel px-1",
        // Beside the docked sidebar of a phone turned sideways it starts where the sidebar ends.
        !isMobile && open ? "start-64" : "start-0",
      )}
    >
      {/* The docked sidebar carries its own toggle while it is open. */}
      {(isMobile || !open) && (
        <Button variant="ghost" size="icon" aria-label="Toggle sidebar" onClick={toggleSidebar}>
          <Icon icon={SidebarToggle} />
        </Button>
      )}
      <Button variant="ghost" size="icon" aria-label="New note" className="ms-auto" onClick={onCreateNew}>
        <Icon icon={Add} />
      </Button>
    </div>
  );
}
