"use client";

import {
  Dialog,
  DialogAction,
  DialogBody,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/sodium/ui/dialog";
import { useEditorSettings } from "@/contexts/editor-settings-context";
import { useIsTouchDevice } from "@/hooks/use-touch-device";
import { useStoredString, writeStoredString } from "@/hooks/use-stored-string";
import { editorFocusTarget } from "@/lib/editor-focus";

const WELCOME_DISMISSED_KEY = "monotes-welcome-dismissed";

interface Point {
  title: string;
  body: string;
  /** Shown only where it holds: with Vim on, or on a touch or pointer device. */
  when?: "vim" | "touch" | "pointer";
}

const POINTS: Point[] = [
  {
    title: "Notes stay on this device",
    body: "Each note is saved in this browser as you type. Nothing is uploaded unless you choose to.",
  },
  {
    title: "Sync is per note",
    body: "Sign in, then press Local only on a note to sync that note to your account. Every other note stays here.",
  },
  {
    title: "Vim is on",
    body: "An empty note opens in Insert mode, so you can type now. Press Esc for Normal mode and i to type again. Turn Vim off in Settings, under Editor.",
    when: "vim",
  },
  {
    title: "The top bar fades while you type",
    body: "Move the pointer, or press Tab or Esc, to bring it back.",
    when: "pointer",
  },
  {
    title: "The top bar fades while you type",
    body: "Tap the page to bring it back.",
    when: "touch",
  },
  {
    title: "Coding agents, one note at a time",
    body: "Sign in and press Agent access, the key, on a note to let Claude Code, Codex or Cursor read or edit that note while you write.",
  },
];

/** Shown the first time a note opens on this device. */
export default function WelcomeDialog() {
  // Open until it's dismissed on this device. While hydrating the key reads as undefined, so it stays closed.
  const open = useStoredString(WELCOME_DISMISSED_KEY) === null;
  const { settings } = useEditorSettings();
  const isTouchDevice = useIsTouchDevice();
  const holds = { vim: settings.vimMode, touch: isTouchDevice, pointer: !isTouchDevice };

  const handleOpenChange = (next: boolean) => {
    if (!next) writeStoredString(WELCOME_DISMISSED_KEY, "true");
  };

  return (
    <Dialog open={open} onOpenChange={handleOpenChange}>
      <DialogContent showCloseButton={false} finalFocus={editorFocusTarget}>
        <DialogHeader>
          <DialogTitle>Welcome to Monotes</DialogTitle>
        </DialogHeader>
        <DialogBody>
          <DialogDescription>A Markdown notepad that keeps your notes on this device.</DialogDescription>
          <dl className="mt-1 flex flex-col">
            {POINTS.filter((point) => !point.when || holds[point.when]).map((point) => (
              <div key={point.title} className="rule-row flex flex-col gap-1 py-3">
                <dt className="type-label text-text-1">{point.title}</dt>
                <dd className="type-body-sm text-text-2">{point.body}</dd>
              </div>
            ))}
          </dl>
        </DialogBody>
        <DialogFooter defaultAction="primary">
          <DialogAction>Start writing</DialogAction>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
