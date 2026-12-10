"use client";

import { useRef, useState, type KeyboardEvent, type RefObject } from "react";
import Link from "next/link";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/sodium/ui/dialog";
import {
  Command,
  CommandFooter,
  CommandGroup,
  CommandHint,
  CommandInput,
  CommandItem,
  CommandList,
  CommandLoading,
  CommandShortcut,
} from "@/components/sodium/ui/command";
import { HighlightedText } from "@/components/highlighted-text";
import { summarizeNote, summarizeSearchResult, UNTITLED_NOTE } from "@/lib/note-summary";
import { useNoteSearch } from "@/hooks/useNoteSearch";
import { NOTE_SHORTCUTS, useNoteActions, type NoteAction } from "@/lib/note-actions";
import { createTitleTooltip, showTitleOf, TitleTooltips, TitleTooltipTrigger } from "./title-tooltip";

// The results share one tooltip for a title the row cuts off.
const resultTitles = createTitleTooltip();

interface NotesSearchDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onSelect: (id: string) => void;
  /** What opened the search, found again when it closes. */
  findOpener: () => HTMLElement | null;
}

/* The open note's actions that a search names: by their label or their Ex command. All of them with no search. */
function matchingActions(actions: readonly NoteAction[], search: string) {
  const words = search.toLowerCase().split(/\s+/).filter(Boolean);
  return actions.filter((action) => {
    const text = `${action.label} ${NOTE_SHORTCUTS[action.id].ex}`.toLowerCase();
    return words.every((word) => text.includes(word));
  });
}

function SearchResults({
  onSelect,
  onAction,
  inputRef,
}: {
  onSelect: (id: string) => void;
  onAction: (action: NoteAction) => void;
  inputRef: RefObject<HTMLInputElement | null>;
}) {
  const [searchQuery, setSearchQuery] = useState("");
  const { notes, query, isLoading } = useNoteSearch(searchQuery);
  // Empty anywhere but on a note: the open note publishes its actions and clears them when it closes.
  const noteActions = useNoteActions();
  // The notes answer a search a moment after it is typed. The actions wait for them, so the list changes once and
  // its first row, the one Enter runs, is a note whenever a note matches.
  const settled = !isLoading && searchQuery.trim() === query;
  const actions = settled ? matchingActions(noteActions, query) : [];

  // The arrow keys choose a row while focus stays in the field, so the chosen row shows its title as a focused one
  // would. It reads the row once the key has moved the choice; any other key is typing, which changes the rows.
  const showChosenTitle = (event: KeyboardEvent<HTMLDivElement>) => {
    const list = event.currentTarget;
    const moves = ["ArrowDown", "ArrowUp", "Home", "End"].includes(event.key) || (event.ctrlKey && /^[np]$/.test(event.key));
    if (!moves) return showTitleOf(resultTitles, null);
    requestAnimationFrame(() => showTitleOf(resultTitles, list.querySelector('[role="option"][aria-selected="true"]')));
  };

  return (
    <TitleTooltips handle={resultTitles} beside='[data-slot="command-dialog"]' align="start">
    <Command shouldFilter={false} label="Search notes" loop onKeyDown={showChosenTitle}>
      <CommandInput
        ref={inputRef}
        placeholder="Search notes..."
        value={searchQuery}
        onValueChange={setSearchQuery}
      />
      {isLoading ? (
        <CommandLoading>Loading notes...</CommandLoading>
      ) : notes.length === 0 && (!settled || actions.length === 0) ? (
        <p role="status" className="px-inset py-6 text-center type-body-sm text-text-2">
          {query ? `No notes matching "${query}".` : "No notes yet."}
        </p>
      ) : null}
      <CommandList
        aria-label={query ? `Search results (${notes.length})` : "Recent notes"}
        aria-busy={searchQuery.trim() !== query}
      >
        {!isLoading &&
          notes.map((note) => (
            <CommandItem
              key={note.id}
              value={note.id}
              onSelect={onSelect}
              // Previews run to three lines, so rows keep their height and the list scrolls instead.
              className="shrink-0 items-stretch type-body-sm"
            >
              <TitleTooltipTrigger
                handle={resultTitles}
                title={summarizeNote(note.content, 40).title}
                render={<Link href={`/${note.id}`} />}
                tabIndex={-1}
                onClick={(event) => {
                  // A modified click opens the note in a new tab and leaves this one, and the search, as they are.
                  if (event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) {
                    event.stopPropagation();
                    return;
                  }
                  event.preventDefault();
                }}
                className="-mx-(--menu-px) flex min-w-0 flex-1 border-b border-line-faint px-(--menu-px) py-2"
              >
                <NoteRowSummary content={note.content} query={query} />
              </TitleTooltipTrigger>
            </CommandItem>
          ))}
        {/* What the open note can do, each with its shortcut. After the notes, so Enter on a new search still opens the
            first note. */}
        {actions.length > 0 && (
        <CommandGroup heading="This note">
          {actions.map((action) => (
            <CommandItem key={action.id} value={`action:${action.id}`} onSelect={() => onAction(action)} className="shrink-0">
              <span className="min-w-0 truncate">{action.label}</span>
              <CommandShortcut keys={NOTE_SHORTCUTS[action.id].keys} />
            </CommandItem>
          ))}
        </CommandGroup>
        )}
      </CommandList>
      <CommandFooter>
        <CommandHint keys="up+down">Navigate</CommandHint>
        <CommandHint keys="enter">Open</CommandHint>
        <span className="ms-auto">
          <CommandHint keys="esc">Close</CommandHint>
        </span>
      </CommandFooter>
    </Command>
    </TitleTooltips>
  );
}

export default function NotesSearchDialog({
  open,
  onOpenChange,
  onSelect,
  findOpener,
}: NotesSearchDialogProps) {
  const selectedNote = useRef(false);
  const input = useRef<HTMLInputElement>(null);

  // An action runs once the search has closed and handed focus back, so a dialog it opens keeps the focus it takes.
  const chosenAction = useRef<NoteAction | null>(null);
  const runAction = (action: NoteAction) => {
    chosenAction.current = action;
    selectedNote.current = true;
    onOpenChange(false);
  };

  const selectNote = (id: string) => {
    selectedNote.current = true;
    onOpenChange(false);
    onSelect(id);
  };

  // The sidebar's toggle on screen: the top bar's, or on a phone, where the top bar is hidden, the bottom bar's.
  const shownSidebarToggle = () =>
    [...document.querySelectorAll<HTMLElement>(
      ':is(nav, [data-slot="thumb-bar"], [data-slot="page-bar"]) button[aria-label="Toggle sidebar"]',
    )].find((button) => button.getClientRects().length > 0) ?? null;

  // A chosen note or action takes focus in the editor; otherwise focus goes back to what opened the search.
  const focusAfterClose = () => {
    const opener = findOpener();
    const target = selectedNote.current
      ? document.querySelector<HTMLElement>('.cm-content[contenteditable="true"]')
      : opener ?? shownSidebarToggle();
    selectedNote.current = false;
    return target ?? true;
  };

  return (
    <Dialog
      open={open}
      onOpenChange={onOpenChange}
      onOpenChangeComplete={(nowOpen) => {
        const action = chosenAction.current;
        chosenAction.current = null;
        if (!nowOpen) action?.run();
      }}
    >
      <DialogContent
        data-slot="command-dialog"
        size="lg"
        className="top-[20dvh] flex max-h-[min(calc(var(--row)*12),calc(80dvh-var(--space-8)))] translate-y-0 flex-col"
        initialFocus={input}
        finalFocus={focusAfterClose}
      >
        <DialogHeader>
          <DialogTitle>Search notes</DialogTitle>
        </DialogHeader>
        <DialogDescription className="sr-only">
          Search your notes without leaving the current note. Use the arrow keys to choose a note and Enter to open it.
        </DialogDescription>
        <SearchResults onSelect={selectNote} onAction={runAction} inputRef={input} />
      </DialogContent>
    </Dialog>
  );
}

/** A result reads as the note's title, then the line that matched the query or the start of its text. */
function NoteRowSummary({ content, query }: { content: string; query: string }) {
  const { title, preview, titleMatch, snippet } = summarizeSearchResult(content, query, 40);
  return (
    <span className="flex min-w-0 flex-col">
      <span data-slot="note-title" className="truncate text-text-1">
        {titleMatch ? <HighlightedText {...titleMatch} /> : (title ?? UNTITLED_NOTE)}
      </span>
      {snippet ? (
        <span className="line-clamp-2 break-words text-text-2"><HighlightedText {...snippet} /></span>
      ) : (
        preview && <span className="line-clamp-2 break-words text-text-2">{preview}</span>
      )}
    </span>
  );
}
