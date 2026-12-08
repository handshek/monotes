"use client";

import { memo, useEffect, useMemo, useRef, useState, type MouseEvent } from "react";
import Image from "next/image";
import {
  Sidebar,
  SidebarContent,
  SidebarFooter,
  SidebarHeader,
  useSidebar,
} from "@/components/sidebar";
import { Button } from "@/components/sodium/ui/button";
import { Kbd } from "@/components/sodium/ui/kbd";
import {
  Item,
  ItemActions,
  ItemGroup,
  ItemLink,
  ItemTitle,
} from "@/components/sodium/ui/item";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/sodium/ui/dropdown-menu";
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
import {
  Icon,
  Add,
  Download,
  Logout,
  OverflowMenuHorizontal,
  Search,
  SidebarToggle,
  TrashCan,
  User,
} from "@/components/sodium/icon";
import { toast } from "@/components/sodium/ui/toast";
import { createNewNote, getNote } from "@/lib/local-notes";
import { setCurrentOwner } from "@/lib/current-owner";
import { LOCAL_OWNER } from "@/lib/local-db";
import { useNoteList, type NoteListEntry } from "@/hooks/useNoteList";
import { generateSlug } from "@/lib/ids";
import { noteTitle, summarizeNote, UNTITLED_NOTE } from "@/lib/note-summary";
import { Authenticated, Unauthenticated, useMutation, useQuery } from "convex/react";
import { useAuthActions } from "@convex-dev/auth/react";
import { useRouter, usePathname } from "next/navigation";
import { api } from "../../../convex/_generated/api";
import { useNoteSync } from "@/contexts/note-sync-context";
import { useUploadQueue } from "@/contexts/upload-queue-context";
import LocalNotesOffer from "./local-notes-offer";
import FeedbackLink from "./feedback-link";
import { LegalLinks } from "@/components/legal/legal-links";
import { forgetLocalNote } from "@/lib/collab/store";
import { useGoToSignIn } from "@/hooks/use-go-to-sign-in";
import { downloadNote } from "@/lib/note-export";
import { purgeLocalTrash, restoreLocalNote, trashLocalNote } from "@/lib/trash";
import { useIdle } from "@/hooks/use-idle";
import dynamic from "next/dynamic";

// Search loads once the page is idle, or at once when opened, so a note is editable before its code arrives.
const NotesSearchDialog = dynamic(() => import("./notes-search-dialog"), { ssr: false });

/* Where a note lives, which decides what deleting it does: Local only, in the account, or connected for agents. */
type NotePlace = "device" | "account" | "connected";

interface DeleteTarget {
  id: string;
  title: string;
  place: NotePlace;
  /* Whether this device holds a copy, or only the account does. */
  here: boolean;
}

const DELETE_EFFECT: Record<NotePlace, string> = {
  device: "It moves to Trash on this device, with any Kept text, and is erased 30 days later.",
  account:
    "It leaves your account and this device now and moves to Trash. Monotes erases the cloud copy 30 days later. A device that already has a copy keeps it, as Local only.",
  connected:
    "It leaves your account and this device now, and agents lose access to it. It stays in Trash for 30 days, then Monotes erases it and its history.",
};

export default function NotesSidebar() {
  const { toggleSidebar, setOpenMobile } = useSidebar();
  const router = useRouter();
  const pathname = usePathname();
  const goToSignIn = useGoToSignIn();
  const { signOut } = useAuthActions();
  const currentUser = useQuery(api.user.currentUser);
  const { syncNow } = useNoteSync();
  const [searchOpen, setSearchOpen] = useState(false);
  const searchTrigger = useRef<HTMLButtonElement>(null);
  const searchOpener = useRef<HTMLElement | null>(null);
  // Crossing the phone breakpoint rebuilds the sidebar, so what opened search can be gone by the time it closes.
  const findSearchOpener = () =>
    searchOpener.current?.isConnected ? searchOpener.current : searchTrigger.current;
  const [deleteTarget, setDeleteTarget] = useState<DeleteTarget | null>(null);
  const [deleteOpen, setDeleteOpen] = useState(false);
  const deleteCloudNote = useMutation(api.collab.deleteCloudNote);
  const restoreCloudNote = useMutation(api.deletion.restoreNote);
  const queue = useUploadQueue();

  const { notes = [] } = useNoteList();
  const idle = useIdle();

  const handleSignOut = async () => {
    try {
      await signOut();
      // The only thing that takes a device back to the Local user.
      setCurrentOwner(LOCAL_OWNER);
      router.push("/");
      toast("Signed out. Your notes stay on this device and come back when you sign in.");
    } catch (error) {
      console.error("Failed to sign out:", error);
    }
  };

  const onCreateNew = async () => {
    try {
      const slug = generateSlug();
      const note = await createNewNote(slug);
      setOpenMobile(false);
      router.push(`/${note.id}`);
    } catch {
      toast.fail("Could not create note. Please try again.");
    }
  };

  const onSearch = () => {
    searchOpener.current = searchTrigger.current;
    setOpenMobile(false);
    setSearchOpen(true);
  };

  // Local only notes past their 30 days in Trash are erased whenever the app opens.
  useEffect(() => {
    void purgeLocalTrash();
  }, []);

  useEffect(() => {
    const handleSearchShortcut = (event: KeyboardEvent) => {
      if (
        event.key.toLowerCase() !== "k" ||
        !(event.metaKey || event.ctrlKey) ||
        event.altKey || event.shiftKey || event.isComposing
      ) return;

      if (!searchOpen && document.querySelector(
        ':is([role="dialog"], [role="alertdialog"]):is([data-state="open"], [data-open]):not([data-sidebar="sidebar"])',
      )) return;

      event.preventDefault();
      event.stopPropagation();
      if (event.repeat) return;
      if (searchOpen) {
        setSearchOpen(false);
      } else {
        searchOpener.current = document.activeElement instanceof HTMLElement
          ? document.activeElement : null;
        setOpenMobile(false);
        setSearchOpen(true);
      }
    };
    document.addEventListener("keydown", handleSearchShortcut, true);
    return () => document.removeEventListener("keydown", handleSearchShortcut, true);
  }, [searchOpen, setOpenMobile]);

  const displayName = currentUser?.name || currentUser?.email || "User";
  const currentNoteId = pathname?.replace(/^\//, "") || null;

  const openNote = async (targetNoteId: string) => {
    setOpenMobile(false);
    const currentNoteIdFromPath = pathname?.replace(/^\//, "") || null;
    if (targetNoteId === currentNoteIdFromPath) return;

    if (currentNoteIdFromPath && syncNow) {
      try {
        await syncNow();
      } catch (error) {
        console.error("Sync failed before navigation:", error);
      }
    }
    router.push(`/${targetNoteId}`);
  };

  const handleNoteClick = (
    event: MouseEvent<HTMLAnchorElement>,
    targetNoteId: string,
  ) => {
    if (event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
    event.preventDefault();
    void openNote(targetNoteId);
  };

  // A note only in the account lists just its opening lines, so the download reads the whole note from this device.
  const download = async (entry: RowNote) => {
    const note = await getNote(entry.id);
    if (!note) {
      toast(`Open “${noteTitle(entry.content)}” to download it. Only its first lines are on this device.`);
      return;
    }
    downloadNote(note.content);
  };

  const askToDelete = async (entry: RowNote) => {
    const note = await getNote(entry.id);
    const place: NotePlace = note?.collab ? "connected" : note?.cloudStatus === "local" ? "device" : "account";
    setDeleteTarget({ id: entry.id, title: noteTitle(note?.content ?? entry.content), place, here: !!note });
    setDeleteOpen(true);
  };

  // A refusal is thrown, so the dialog stays open and says why nothing was deleted.
  const undoDelete = async ({ id, title, place }: DeleteTarget) => {
    const restored =
      place === "device"
        ? await restoreLocalNote(id)
        : await restoreCloudNote({ noteId: id }).then(
            (result) => result.status === "restored",
            () => false,
          );
    if (restored) toast.success(`Restored “${title}”.`, { id: `note-deleted-${id}` });
    else toast.fail(`Couldn’t restore “${title}”. Find it in Trash.`, { id: `note-deleted-${id}` });
  };

  const handleDeleteNote = async (target: DeleteTarget) => {
    const { id, title, place, here } = target;
    if (place === "device") {
      await trashLocalNote(id);
    } else {
      // The server confirms first: agent access ends, and the account forgets
      // the note, only once it does, so nothing leaves this device before then.
      if (!navigator.onLine) {
        throw new Error(`You’re offline, so “${title}” wasn’t deleted. Connect to the internet to delete it from your account.`);
      }
      const result = await queue
        .deleteFromCloud(id, async () => {
          const result = await deleteCloudNote({ noteId: id });
          if (result.status !== "signed_out" && here) await forgetLocalNote(id);
          return result;
        })
        .catch(() => {
          throw new Error(`Monotes couldn’t reach your account, so “${title}” wasn’t deleted. Try again.`);
        });
      if (result.status === "signed_out") {
        throw new Error(
          `Your session has ended, so “${title}” wasn’t deleted. Sign in again to delete it from your account. Until then it stays on this device.`,
        );
      }
    }
    // On a phone the drawer would cover the toast and its Undo.
    setOpenMobile(false);
    toast(`Moved “${title}” to Trash.`, {
      id: `note-deleted-${id}`,
      action: { label: "Undo", onClick: () => void undoDelete(target) },
    });
    if (currentNoteId === id) {
      router.push("/");
    }
  };

  // The rows keep the same handlers from one change to the next, so typing in a note re-renders only its own row.
  const latestRowActions = useRef({ click: handleNoteClick, download, askToDelete });
  useEffect(() => {
    latestRowActions.current = { click: handleNoteClick, download, askToDelete };
  });
  const rowActions = useMemo<NoteRowActions>(
    () => ({
      click: (event, id) => latestRowActions.current.click(event, id),
      download: (note) => void latestRowActions.current.download(note),
      remove: (note) => void latestRowActions.current.askToDelete(note),
    }),
    [],
  );

  return (
    <>
      <Sidebar>
        <SidebarHeader>
          <Button
            variant="ghost"
            size="icon-sm"
            className="-ms-1"
            onClick={toggleSidebar}
            aria-label="Toggle sidebar"
          >
            <Icon icon={SidebarToggle} />
          </Button>
          <span className="min-w-0 truncate">Monotes</span>
        </SidebarHeader>
        <SidebarContent>
          <div className="flex flex-col border-b border-line py-1">
            <Button
              variant="ghost"
              className="w-full justify-start"
              onClick={onCreateNew}
            >
              <Icon icon={Add} />
              New Note
            </Button>
            <Button
              ref={searchTrigger}
              variant="ghost"
              className="w-full justify-start"
              onClick={onSearch}
              aria-keyshortcuts="Meta+K Control+K"
            >
              <Icon icon={Search} />
              <span className="min-w-0 truncate">Search</span>
              <span aria-hidden="true" className="ms-auto pointer-coarse:hidden">
                <Kbd keys="mod+k" />
              </span>
            </Button>
            <Button
              variant="ghost"
              className="w-full justify-start"
              aria-current={pathname === "/trash" ? "page" : undefined}
              onClick={() => {
                setOpenMobile(false);
                router.push("/trash");
              }}
            >
              <Icon icon={TrashCan} />
              Trash
            </Button>
          </div>
          {/* With no notes the page itself says so and offers the first one; the sidebar stays quiet. */}
          {notes.length > 0 && (
            <h2 className="px-inset pt-3 pb-1 type-micro text-text-3">Notes</h2>
          )}
          {notes.length === 0 ? null : (
            <ItemGroup variant="plain" aria-label="Notes">
              {notes.map((n) => (
                <NoteRow key={n.id} id={n.id} content={n.content} selected={currentNoteId === n.id} actions={rowActions} />
              ))}
            </ItemGroup>
          )}
        </SidebarContent>
        <SidebarFooter>
          <Unauthenticated>
            <div className="flex flex-col gap-2">
              <Button
                variant="secondary"
                className="w-full"
                onClick={goToSignIn}
              >
                Sign in
              </Button>
              <p className="type-caption text-text-2">
                Sign in to sync notes across devices and connect coding agents
              </p>
            </div>
          </Unauthenticated>
          <Authenticated>
            <LocalNotesOffer />
            {currentUser && (
              <div className="flex w-full items-center gap-2">
                <div className="flex min-w-0 flex-1 items-center gap-2">
                  <div className="flex size-8 shrink-0 items-center justify-center overflow-hidden border border-line bg-page text-text-2">
                    {currentUser.image ? (
                      <Image
                        src={currentUser.image}
                        alt={displayName}
                        width={32}
                        height={32}
                        className="size-full object-cover"
                      />
                    ) : (
                      <Icon icon={User} />
                    )}
                  </div>
                  <div className="flex min-w-0 flex-1 flex-col">
                    <span className="type-micro text-text-3">Signed in as</span>
                    <span
                      className="truncate type-body-sm text-text-1"
                      title={displayName}
                    >
                      {displayName}
                    </span>
                  </div>
                </div>
                <Button
                  variant="ghost"
                  size="icon"
                  title="Sign out"
                  onClick={handleSignOut}
                  aria-label="Sign out"
                >
                  <Icon icon={Logout} />
                </Button>
              </div>
            )}
          </Authenticated>
          {/* The negative margin cancels the ghost button's padding, so its label lines up with the text above. */}
          <div className="-mx-2.5 mt-2">
            <FeedbackLink />
          </div>
          <LegalLinks className="mt-1" />
        </SidebarFooter>
      </Sidebar>
      <Dialog role="alertdialog" open={deleteOpen} onOpenChange={setDeleteOpen}>
        <DialogContent size="sm">
          <DialogHeader>
            <DialogTitle className="break-words">Delete “{deleteTarget?.title}”?</DialogTitle>
          </DialogHeader>
          <DialogBody>
            <DialogDescription>{deleteTarget && DELETE_EFFECT[deleteTarget.place]}</DialogDescription>
          </DialogBody>
          <DialogFooter>
            <DialogClose>Cancel</DialogClose>
            <DialogAction
              variant="destructive"
              onAction={() => {
                if (deleteTarget) return handleDeleteNote(deleteTarget);
              }}
            >
              Delete note
            </DialogAction>
          </DialogFooter>
        </DialogContent>
      </Dialog>
      {(idle || searchOpen) && (
        <NotesSearchDialog
          open={searchOpen}
          onOpenChange={setSearchOpen}
          onSelect={openNote}
          findOpener={findSearchOpener}
        />
      )}
    </>
  );
}

type RowNote = Pick<NoteListEntry, "id" | "content">;

interface NoteRowActions {
  click: (event: MouseEvent<HTMLAnchorElement>, id: string) => void;
  download: (note: RowNote) => void;
  remove: (note: RowNote) => void;
}

/* One note in the list, with its options menu. Re-renders only when its own note changes. */
const NoteRow = memo(function NoteRow({
  id,
  content,
  selected,
  actions,
}: RowNote & { selected: boolean; actions: NoteRowActions }) {
  return (
    <Item size="sm" selected={selected} className="group/note">
      <ItemTitle className="min-w-0 flex-1">
        <ItemLink
          href={`/${id}`}
          aria-current={selected ? "page" : undefined}
          onClick={(e) => actions.click(e, id)}
        >
          <NoteRowLabel content={content} />
        </ItemLink>
      </ItemTitle>
      <ItemActions>
        <DropdownMenu modal={false}>
          <DropdownMenuTrigger
            render={
              <Button
                variant="ghost"
                size="icon-sm"
                aria-label={`Options for ${noteTitle(content)}`}
                className="md:opacity-0 md:group-hover/note:opacity-100 md:group-focus-within/note:opacity-100 md:data-popup-open:opacity-100"
              />
            }
          >
            <Icon icon={OverflowMenuHorizontal} />
          </DropdownMenuTrigger>
          <DropdownMenuContent side="bottom" align="start">
            <DropdownMenuItem onClick={() => actions.download({ id, content })}>
              <Icon icon={Download} />
              Download as Markdown
            </DropdownMenuItem>
            <DropdownMenuItem
              variant="destructive"
              onClick={() => actions.remove({ id, content })}
            >
              <Icon icon={TrashCan} />
              Delete
            </DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>
      </ItemActions>
    </Item>
  );
});

/** A note's title in ink, then the start of its text, muted, on the same line. */
function NoteRowLabel({ content }: { content: string | undefined }) {
  const { title, preview } = summarizeNote(content);
  if (!title) return <span className="text-text-3">{UNTITLED_NOTE}</span>;
  return (
    <>
      <span className="text-text-1">{title}</span>
      {preview && (
        <>
          {" "}
          <span className="text-text-3">{preview}</span>
        </>
      )}
    </>
  );
}
