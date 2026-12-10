"use client";

import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type CSSProperties } from "react";
import { useConvex } from "convex/react";
import type { FunctionReturnType } from "convex/server";
import { useRouter } from "next/navigation";
import { toast } from "@/components/sodium/ui/toast";
import { collab } from "@codemirror/collab";
import { indentWithTab } from "@codemirror/commands";
import { markdown } from "@codemirror/lang-markdown";
import { Compartment, EditorSelection, EditorState, Transaction } from "@codemirror/state";
import { EditorView, keymap, placeholder } from "@codemirror/view";
import { basicSetup } from "@uiw/codemirror-extensions-basic-setup";
import { startInsertWhenEmpty, vimWithMode, type VimMode } from "@/lib/vim-mode";
import { commandLineAt, editorThemeExtensions, notePlaceholder } from "./notes-theme";
import { caretAboveKeyboard } from "@/lib/caret-above-keyboard";
import { clickableLinks } from "./clickable-links";
import { escapeThenTabLeaves, TAB_FOCUS_HINT, TAB_FOCUS_HINT_ID } from "@/lib/editor-tab-focus";
import NoteLayout from "./note-layout";
import RecoveryNotice from "./recovery-notice";
import WelcomeDialog from "./welcome-dialog";
import NotePreview from "./note-preview";
import { Alert, AlertAction, AlertDescription, AlertTitle } from "@/components/sodium/ui/alert";
import { Button } from "@/components/sodium/ui/button";
import { useEditorSettings } from "@/contexts/editor-settings-context";
import { useQuietChrome } from "@/contexts/quiet-chrome-context";
import { editorInfo } from "@/lib/editor-info";
import { useNoteSync } from "@/contexts/note-sync-context";
import { useVimCommands } from "@/hooks/useVimCommands";
import { useNotePreview } from "@/hooks/useNotePreview";
import { markEditorReady } from "@/hooks/use-idle";
import { agentMarks } from "@/lib/collab/agent-marks";
import { CollabSession, type SessionStatus } from "@/lib/collab/session";
import type { RestoreReadiness } from "./note-history-dialog";
import { endConnection, markConnected, type EditorText } from "@/lib/collab/store";
import { getNote } from "@/lib/local-notes";
import { noteTitle } from "@/lib/note-summary";
import { useNoteTrash, useTrashedToast } from "@/hooks/useNoteTrash";
import { api } from "../../../convex/_generated/api";
import { convexTransport } from "@/lib/collab/transport";

const alertClass = "mb-4";

type DisconnectStatus = Exclude<FunctionReturnType<typeof api.collab.disconnect>["status"], "disconnected">;

const DISCONNECT_PROBLEMS: Record<DisconnectStatus, string> = {
  signed_out: "Sign in to stop live editing.",
  deleted: "This note was deleted from your cloud account.",
  missing: "This note isn’t in your cloud account.",
  epoch_changed: "This note was connected again on another device. Reopen it and try again.",
};

function editorText(session: CollabSession | null): EditorText | undefined {
  const visible = session?.currentText();
  return session && visible !== null && visible !== undefined ? { visible, confirmed: session.confirmedText() } : undefined;
}
const fallbackClass = "mb-4 whitespace-pre-wrap px-2 type-body text-text-1";

interface CollabNoteEditorProps {
  noteId: string;
  epoch: string;
  lastEdited?: number;
  fallbackText: string;
}

const LOADING = { kind: "loading" } as const;

type Phase =
  | { kind: "loading" }
  | { kind: "ready" }
  | { kind: "deleted" }
  | { kind: "failed" }
  | { kind: "unavailable"; reason: "offline" | "signed_out" | "missing" };

/* Vim when it is on, then the reporter that reads Vim's pending keys for the status line. */
function vimExtensions(vimMode: boolean, onMode: (mode: VimMode) => void) {
  return [...(vimMode ? vimWithMode(onMode) : []), editorInfo()];
}

function setupOptions(settings: ReturnType<typeof useEditorSettings>["settings"]) {
  return basicSetup({
    lineNumbers: settings.lineNumbers,
    foldGutter: settings.lineNumbers,
    highlightActiveLine: settings.highlightActiveLine,
    bracketMatching: false,
    autocompletion: false,
    highlightSelectionMatches: false,
  });
}

export default function CollabNoteEditor({ noteId, epoch, lastEdited, fallbackText }: CollabNoteEditorProps) {
  const convex = useConvex();
  const router = useRouter();
  const transport = useMemo(() => convexTransport(convex), [convex]);
  const { settings } = useEditorSettings();
  const { typed } = useQuietChrome();
  const { registerSync, unregisterSync } = useNoteSync();
  const trash = useNoteTrash();
  const toastTrashed = useTrashedToast(trash);
  const [removing, setRemoving] = useState(false);
  const containerRef = useRef<HTMLDivElement>(null);
  const viewRef = useRef<EditorView | null>(null);
  // Where the layout keeps Vim's command line; on the page before the editor is made.
  const commandLineRef = useRef<HTMLDivElement>(null);
  const sessionRef = useRef<CollabSession | null>(null);
  const settingsRef = useRef(settings);
  const typedRef = useRef(typed);
  const compartments = useRef({
    vim: new Compartment(),
    setup: new Compartment(),
    tabSize: new Compartment(),
    readOnly: new Compartment(),
    placeholder: new Compartment(),
  });
  const [generation, setGeneration] = useState(0);
  // The phase belongs to one run of the editor session; a new run starts out loading.
  const run = `${noteId}:${epoch}:${generation}`;
  const [phaseState, setPhaseState] = useState<{ run: string; phase: Phase }>({ run, phase: LOADING });
  const phase = phaseState.run === run ? phaseState.phase : LOADING;
  const [status, setStatus] = useState<SessionStatus | null>(null);
  // Set while this tab stops live editing, so the server's answer isn't
  // reported as a stop made on another device.
  const stoppingRef = useRef(false);

  /* Live editing ended elsewhere: become the ordinary note the server now holds. */
  const adoptOrdinary = useCallback(
    async (editor?: EditorText) => {
      const cloud = await convex.query(api.collab.openContent, { noteId });
      if (!cloud || cloud.epoch) return false;
      const changed = await endConnection(noteId, epoch, cloud, editor);
      if (changed) toast("Live editing was stopped on another device. This note is Synced.");
      return changed;
    },
    [convex, noteId, epoch],
  );
  const [vimMode, setVimMode] = useState<VimMode>("normal");

  const handleSave = useCallback(() => {
    const session = sessionRef.current;
    if (!session) return true;
    void session.flush().then(({ savedLocally, pending }) => {
      if (!savedLocally) toast.fail("Couldn’t save note");
      else if (pending > 0) toast.success("Saved on this device. Sending when connected.");
      else toast.success("Saved");
    });
    return true;
  }, []);
  const saveRef = useRef(handleSave);

  // CodeMirror's handlers, made once per editor, read the latest settings and callbacks through these refs.
  useLayoutEffect(() => {
    settingsRef.current = settings;
    typedRef.current = typed;
    saveRef.current = handleSave;
  });

  useVimCommands(settings.vimMode, settings.vimCommands, handleSave);

  // Back from the preview, the note is where the cursor is: the page lost its place while the editor was hidden.
  const focusEditor = useCallback(() => {
    const view = viewRef.current;
    if (!view) return;
    view.focus();
    view.dispatch({ effects: EditorView.scrollIntoView(view.state.selection.main.head, { y: "center" }) });
  }, []);
  const preview = useNotePreview({ noteId, focusEditor, save: handleSave });
  // The preview follows the shared text, agent edits included, while it is open. Read before paint, so it
  // never shows empty, and again when live editing reopens with a new editor.
  const [previewText, setPreviewText] = useState("");
  const previewOpenRef = useRef(false);
  useLayoutEffect(() => {
    previewOpenRef.current = preview.open;
    if (preview.open) setPreviewText(viewRef.current?.state.doc.toString() ?? fallbackText);
  }, [preview.open, fallbackText, phase]);

  useEffect(() => {
    registerSync(noteId, async () => {
      await sessionRef.current?.flush();
    });
    return () => unregisterSync();
  }, [noteId, registerSync, unregisterSync]);

  useEffect(() => {
    let cancelled = false;
    let session: CollabSession | null = null;
    let view: EditorView | null = null;
    const setPhase = (next: Phase) => setPhaseState({ run, phase: next });
    const start = async () => {
      const opened = await CollabSession.open(noteId, epoch, transport, {
        onStatus: (next) => {
          if (!cancelled) setStatus(next);
          if (next.connection === "deleted" && !cancelled) setPhase({ kind: "deleted" });
        },
        onAgentEdit: (name) => toast(`${name} edited this note`, { id: `agent-edit-${noteId}` }),
        onReset: () => {
          toast.warn("Some changes couldn’t be merged. Monotes put them under Kept text for you to review.");
          if (!cancelled) setGeneration((value) => value + 1);
        },
        onDisconnected: () => {
          if (stoppingRef.current) return;
          void adoptOrdinary(editorText(session)).catch(() => {
            if (!cancelled) setPhase({ kind: "unavailable", reason: "offline" });
          });
        },
      });
      if (cancelled) {
        if (opened.kind === "ready") opened.session.dispose();
        return;
      }
      if (opened.kind === "deleted") return setPhase({ kind: "deleted" });
      if (opened.kind === "disconnected") {
        // Unsent queues from this device are kept as Kept text.
        if (!(await adoptOrdinary())) setPhase({ kind: "unavailable", reason: "missing" });
        return;
      }
      if (opened.kind === "unavailable") return setPhase({ kind: "unavailable", reason: opened.reason });
      if (opened.kind === "epoch_changed") {
        // The note was connected again elsewhere; switch this device to it.
        // Unsent text from the old connection is kept by the next session.
        await markConnected(noteId, opened.epoch, opened.text, Date.now());
        return;
      }
      session = opened.session;
      const current = settingsRef.current;
      const { vim: vimCompartment, setup, tabSize, readOnly, placeholder: hint } = compartments.current;
      view = new EditorView({
        parent: containerRef.current ?? undefined,
        state: EditorState.create({
          doc: opened.doc,
          extensions: [
            vimCompartment.of(vimExtensions(current.vimMode, setVimMode)),
            hint.of(placeholder(notePlaceholder(current.vimMode))),
            setup.of(setupOptions(current)),
            keymap.of([indentWithTab]),
            escapeThenTabLeaves,
            markdown(),
            clickableLinks(),
            ...editorThemeExtensions(),
            EditorView.scrollMargins.of(() => ({ top: 200, bottom: 200 })),
            caretAboveKeyboard,
            keymap.of([{ key: "Mod-s", run: () => saveRef.current(), preventDefault: true }]),
            tabSize.of(EditorState.tabSize.of(current.tabSize)),
            readOnly.of(EditorState.readOnly.of(false)),
            collab({ startVersion: opened.version, clientID: opened.clientId }),
            agentMarks(),
            commandLineAt(commandLineRef.current),
            EditorView.updateListener.of((update) => {
              session?.handleUpdate(update);
              if (update.docChanged && previewOpenRef.current) setPreviewText(update.state.doc.toString());
              if (update.docChanged && update.transactions.some((tr) => tr.isUserEvent("input") || tr.isUserEvent("delete"))) {
                typedRef.current();
              }
            }),
            EditorView.contentAttributes.of({ "aria-label": "Note text", "data-collab": "true" }),
          ],
        }),
      });
      viewRef.current = view;
      sessionRef.current = session;
      session.attach(view);
      view.focus();
      const end = view.state.doc.length;
      view.dispatch({
        selection: EditorSelection.cursor(end),
        effects: EditorView.scrollIntoView(end, { y: "center" }),
        annotations: Transaction.addToHistory.of(false),
      });
      startInsertWhenEmpty(view);
      markEditorReady();
      setPhase({ kind: "ready" });
    };
    start().catch(() => {
      // Local storage or tab identity failed. Nothing was replaced; show the
      // last saved text and let the person retry.
      session?.dispose();
      view?.destroy();
      session = null;
      view = null;
      if (!cancelled) setPhase({ kind: "failed" });
    });
    return () => {
      cancelled = true;
      session?.dispose();
      view?.destroy();
      if (sessionRef.current === session) sessionRef.current = null;
      if (viewRef.current === view) viewRef.current = null;
    };
  }, [noteId, epoch, transport, generation, adoptOrdinary, run]);

  useEffect(() => {
    const view = viewRef.current;
    if (!view) return;
    const { vim: vimCompartment, setup, tabSize, placeholder: hint } = compartments.current;
    view.dispatch({
      effects: [
        vimCompartment.reconfigure(vimExtensions(settings.vimMode, setVimMode)),
        hint.reconfigure(placeholder(notePlaceholder(settings.vimMode))),
        setup.reconfigure(setupOptions(settings)),
        tabSize.reconfigure(EditorState.tabSize.of(settings.tabSize)),
      ],
    });
  }, [settings, phase]);

  useEffect(() => {
    const view = viewRef.current;
    if (!view) return;
    view.dispatch({
      effects: compartments.current.readOnly.reconfigure(EditorState.readOnly.of(phase.kind === "deleted")),
    });
  }, [phase]);

  const appendRecovered = useCallback((text: string) => {
    sessionRef.current?.appendText(text);
  }, []);

  /*
   * Stop live editing from this tab: send what it can, end collaboration on
   * the server, then switch to the ordinary editor without losing typing.
   */
  const stopLiveEditing = useCallback(async () => {
    if (!navigator.onLine) throw new Error("Connect to the internet to stop live editing");
    const session = sessionRef.current;
    stoppingRef.current = true;
    try {
      await session?.flush();
      const result = await convex.mutation(api.collab.disconnect, { noteId, epoch });
      if (result.status !== "disconnected") throw new Error(DISCONNECT_PROBLEMS[result.status]);
      await endConnection(noteId, epoch, result, editorText(session));
    } catch (error) {
      stoppingRef.current = false;
      throw error instanceof Error && error.message ? error : new Error("Couldn’t stop live editing. Try again.");
    }
  }, [convex, noteId, epoch]);

  /*
   * The note was deleted on another device. If the account still holds it in
   * its Trash, this device forgets its copy, unless the copy holds Kept text:
   * then the copy waits in this device's Trash too. If the account's copy is
   * already erased, this copy is the only one, so it goes to this device's Trash.
   */
  const removeFromDevice = async () => {
    setRemoving(true);
    try {
      const target = { id: noteId, title: noteTitle((await getNote(noteId))?.content ?? fallbackText), place: "connected" as const };
      const trashedTo = await trash.removeDeletedCopy(target);
      if (trashedTo === "device") toastTrashed(target, trashedTo);
      if (trashedTo === "both") {
        toast(`Moved this device’s copy of “${target.title}” to Trash, with its Kept text.`, { id: `note-deleted-${noteId}` });
      }
      router.push("/");
    } catch (error) {
      toast.fail(error instanceof Error ? error.message : "Couldn’t remove this note from this device. Try again.");
      setRemoving(false);
    }
  };

  const flushForRestore = useCallback(async (): Promise<RestoreReadiness> => {
    const session = sessionRef.current;
    if (!session) return { ok: false, reason: "unsent" };
    const { pending, problem } = await session.flush();
    if (pending === 0) return { ok: true };
    return { ok: false, reason: problem ?? "unsent" };
  }, []);

  return (
    <div
      className="editor-shell flex flex-1 flex-col text-(length:--editor-font-size)"
      style={{ "--editor-font-size": `${settings.fontSize}px` } as CSSProperties}
    >
      <WelcomeDialog />
      <p id={TAB_FOCUS_HINT_ID} className="sr-only">{TAB_FOCUS_HINT}</p>
      <NoteLayout
        commandLine={commandLineRef}
        lastEdited={lastEdited}
        cloudStatus="synced"
        noteId={noteId}
        connected={{ status, epoch, flushForRestore, stopLiveEditing }}
        preview={preview}
        vimMode={settings.vimMode ? vimMode : undefined}
        saveFailed={Boolean(status?.storageError)}
      >
        {status?.storageError && (
          <Alert status="fail" className={alertClass}>
            <AlertTitle>Not saved</AlertTitle>
            <AlertDescription>
              Changes aren’t saved to this device. Keep this tab open and try saving again.
            </AlertDescription>
            <AlertAction>
              <Button size="sm" onClick={handleSave}>Retry</Button>
            </AlertAction>
          </Alert>
        )}
        {status?.problem === "note_too_long" && (
          <Alert status="warn" className={alertClass}>
            <AlertTitle>Note too long to send</AlertTitle>
            <AlertDescription>
              This note is over 200,000 characters, so your changes are waiting on this device. Shorten it (or undo a
              large paste) and sending resumes by itself.
            </AlertDescription>
          </Alert>
        )}
        {(status?.problem === "too_large" || status?.problem === "queue_too_large") && (
          <Alert status="warn" className={alertClass}>
            <AlertTitle>Changes too large to send</AlertTitle>
            <AlertDescription>
              {status.problem === "too_large"
                ? "A change here is too large to send, so newer typing is waiting too."
                : "Your recent changes are too large to send together, so they’re waiting."}{" "}
              A copy is under “Kept text”.
            </AlertDescription>
            <AlertAction>
              <Button size="sm" onClick={() => sessionRef.current?.keepTextAndRestart()}>
                Start again from the cloud copy
              </Button>
            </AlertAction>
          </Alert>
        )}
        {status?.problem === "rejected" && (
          <Alert status="fail" className={alertClass}>
            <AlertTitle>Changes not sent</AlertTitle>
            <AlertDescription>
              Monotes couldn’t send your recent changes. They’re saved on this device, and a copy is under “Kept text”.
            </AlertDescription>
            <AlertAction>
              <Button size="sm" onClick={() => sessionRef.current?.retrySending()}>
                Try again
              </Button>
            </AlertAction>
          </Alert>
        )}
        {phase.kind === "deleted" && (
          <Alert status="warn" className={alertClass}>
            <AlertTitle>Note deleted</AlertTitle>
            <AlertDescription>
              This note was deleted from your Monotes account, so agents can no longer reach it. Anything you
              hadn’t sent is kept under “Kept text”.
            </AlertDescription>
            <AlertAction>
              <Button
                variant="secondary"
                size="sm"
                disabled={removing}
                onClick={removeFromDevice}
              >
                Remove from this device
              </Button>
            </AlertAction>
          </Alert>
        )}
        <RecoveryNotice noteId={noteId} onAppend={phase.kind === "ready" ? appendRecovered : null} />
        {phase.kind === "failed" && (
          <>
            <Alert status="fail" className={alertClass}>
              <AlertTitle>Live editing didn’t open</AlertTitle>
              <AlertDescription>
                Monotes couldn’t open live editing for this note in this tab. Your saved text is shown below and
                nothing was changed.
              </AlertDescription>
              <AlertAction>
                <Button size="sm" onClick={() => setGeneration((value) => value + 1)}>
                  Try again
                </Button>
              </AlertAction>
            </Alert>
            {fallbackText && <pre className={fallbackClass}>{fallbackText}</pre>}
          </>
        )}
        {phase.kind === "unavailable" && (
          <>
            <Alert className={alertClass}>
              <AlertTitle>Live editing unavailable</AlertTitle>
              <AlertDescription>
                {phase.reason === "signed_out"
                  ? "Sign in to keep editing this note. It’s connected for agents, so changes go through your Monotes account."
                  : phase.reason === "offline"
                    ? "Connect to the internet to open this note in this tab for the first time."
                    : "This note isn’t available in the account you’re signed in to."}
              </AlertDescription>
              <AlertAction>
                <Button size="sm" onClick={() => setGeneration((value) => value + 1)}>
                  Try again
                </Button>
              </AlertAction>
            </Alert>
            {fallbackText && <pre className={fallbackClass}>{fallbackText}</pre>}
          </>
        )}
        {preview.open && <NotePreview text={previewText} />}
        <div ref={containerRef} className={preview.open ? "cm-container hidden" : "cm-container"} />
      </NoteLayout>
    </div>
  );
}
