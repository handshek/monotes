"use client";

import { useBreakpoint } from "@/hooks/use-breakpoint";
import {
  Dialog,
  DialogBody,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/sodium/ui/dialog";
import {
  Sheet,
  SheetBody,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
} from "@/components/sodium/ui/sheet";
import { SettingsContent } from "./settings-content";
import { editorFocusTarget } from "@/lib/editor-focus";

const DESCRIPTION = "Customize your settings here.";

/* Settings in a bottom sheet on a phone and a dialog elsewhere. */
export default function SettingsDialog({ open, onOpenChange }: { open: boolean; onOpenChange: (open: boolean) => void }) {
  const isMobile = useBreakpoint(768);

  return (
    <>
      <Sheet open={open && isMobile} onOpenChange={onOpenChange}>
        <SheetContent
          side="bottom"
          showCloseButton
          className="h-[calc(100dvh-var(--space-10)*2)]"
          finalFocus={editorFocusTarget}
        >
          <SheetHeader>
            <SheetTitle>Settings</SheetTitle>
          </SheetHeader>
          <SettingsContent
            Body={SheetBody}
            description={
              <SheetDescription className="sr-only">
                {DESCRIPTION}
              </SheetDescription>
            }
          />
        </SheetContent>
      </Sheet>

      <Dialog open={open && !isMobile} onOpenChange={onOpenChange}>
        <DialogContent
          size="lg"
          className="h-[calc(100dvh-var(--space-10)*4)]"
          finalFocus={editorFocusTarget}
        >
          <DialogHeader>
            <DialogTitle>Settings</DialogTitle>
          </DialogHeader>
          <SettingsContent
            Body={DialogBody}
            description={
              <DialogDescription className="sr-only">
                {DESCRIPTION}
              </DialogDescription>
            }
          />
        </DialogContent>
      </Dialog>
    </>
  );
}
