"use client";

import { memo, useCallback, useEffect, useMemo, useRef, useState, type CSSProperties } from "react";
import CodeMirror, { EditorSelection } from "@uiw/react-codemirror";
import { markdown } from "@codemirror/lang-markdown";
import { EditorView, keymap } from "@codemirror/view";
import { EditorState } from "@codemirror/state";
import { toast } from "@/components/sodium/ui/toast";
import { commandLineAt, editorThemeExtensions, notePlaceholder } from "./notes-theme";
import { caretAboveKeyboard } from "@/lib/caret-above-keyboard";
import { clickableLinks } from "./clickable-links";
import { Unauthenticated } from "convex/react";
import Link from "next/link";
import { signInHref } from "@/lib/signin-redirect";
import { useLocalNote } from "@/hooks/useLocalNote";
import { useVimCommands } from "@/hooks/useVimCommands";
import { useNotePreview } from "@/hooks/useNotePreview";
import { markEditorReady } from "@/hooks/use-idle";
import { getNote } from "@/lib/local-notes";
import { useUploadQueue, useUploadStatus } from "@/contexts/upload-queue-context";
import { keepCursorOnCloudText } from "@/lib/cloud-text-extension";
import { escapeThenTabLeaves, TAB_FOCUS_HINT, TAB_FOCUS_HINT_ID } from "@/lib/editor-tab-focus";
import { startInsertWhenEmpty, vimWithMode, type VimMode } from "@/lib/vim-mode";
import NoteLayout from "./note-layout";
import RecoveryNotice from "./recovery-notice";
import WelcomeDialog from "./welcome-dialog";
import NotePreview from "./note-preview";
import { useEditorSettings } from "@/contexts/editor-settings-context";
import { useQuietChrome } from "@/contexts/quiet-chrome-context";
import { editorInfo } from "@/lib/editor-info";
import { Alert, AlertAction, AlertDescription, AlertTitle } from "@/components/sodium/ui/alert";
import { Button, buttonVariants } from "@/components/sodium/ui/button";
import { Document } from "@/components/sodium/icon";
import { Empty, EmptyContent, EmptyDescription, EmptyHeader, EmptyIcon, EmptyTitle } from "@/components/sodium/ui/empty-state";

interface NotesEditorProps {
  noteId: string;
}

/* Memoized: the note view re-renders on each save, and the editor already hears about its own note. */
export default memo(function NotesEditor({ noteId }: NotesEditorProps) {
  const id = noteId ?? "local-default";
  const { note, setMarkdown, saveNow, saveError, replacedRevision, loadError } = useLocalNote(id);
  const queue = useUploadQueue();
  const uploadStatus = useUploadStatus(id);
  const { settings } = useEditorSettings();
  const { typed } = useQuietChrome();
  const viewRef = useRef<EditorView | null>(null);
  const [vimMode, setVimMode] = useState<VimMode>("normal");
  // Where the layout keeps Vim's command line: known once the layout is on the page.
  const [commandLine, setCommandLine] = useState<HTMLDivElement | null>(null);

  // The text is safe once it's on this device, so saving never waits on the cloud.
  const saveAndSync = useCallback(async () => {
    const result = await saveNow();
    queue.uploadNow(id);
    return result;
  }, [saveNow, queue, id]);

  // Before connecting for agents, make every keystroke durable and read the
  // stored text so nothing typed in this editor is left behind.
  const prepareConnect = useCallback(async () => {
    await saveNow();
    return (await getNote(id))?.content ?? "";
  }, [saveNow, id]);

  const appendKept = useCallback((text: string) => {
    if (note) setMarkdown(note.content ? `${note.content}\n\n${text}` : text);
  }, [note, setMarkdown]);

  const showUpdatedNotice = useCallback(() => {
    toast("Updated from another tab", { id: `note-update-${id}` });
  }, [id]);

  useEffect(() => {
    if (replacedRevision) showUpdatedNotice();
  }, [replacedRevision, showUpdatedNotice]);

  const handleSave = useCallback(() => {
    void saveAndSync().then(
      (result) => result === "updated"
        ? showUpdatedNotice()
        : toast.success("Saved"),
      () => toast.fail("Couldn’t save note")
    );
    return true;
  }, [saveAndSync, showUpdatedNotice]);

  useVimCommands(settings.vimMode, settings.vimCommands, handleSave);
  // Back from the preview, the note is where the cursor is: the page lost its place while the editor was hidden.
  const focusEditor = useCallback(() => {
    const view = viewRef.current;
    if (!view) return;
    view.focus();
    view.dispatch({ effects: EditorView.scrollIntoView(view.state.selection.main.head, { y: "center" }) });
  }, []);
  const preview = useNotePreview({ noteId: id, focusEditor, save: handleSave });

  // Built in the browser only: the placeholder is a DOM element (see notePlaceholder).
  const emptyPlaceholder = useMemo(
    () => (typeof document === "undefined" ? "Start typing" : notePlaceholder(settings.vimMode)),
    [settings.vimMode],
  );

  const extensions = useMemo(() => {
    const exts = [
      markdown(),
      keepCursorOnCloudText,
      clickableLinks(),
      escapeThenTabLeaves,
      ...editorThemeExtensions(),
      EditorView.scrollMargins.of(() => ({ top: 200, bottom: 200 })),
      caretAboveKeyboard,
      keymap.of([{ key: "Mod-s", run: handleSave, preventDefault: true }]),
      EditorState.tabSize.of(settings.tabSize),
      // The same name the connected editor has, so a screen reader announces the note the same way in both.
      EditorView.contentAttributes.of({ "aria-label": "Note text" }),
    ];

    if (settings.vimMode) {
      exts.push(...vimWithMode(setVimMode));
    }
    // After Vim, whose pending keys it reports.
    exts.push(editorInfo(), commandLineAt(commandLine));

    return exts;
  }, [handleSave, settings.vimMode, settings.tabSize, commandLine]);

  // The CodeMirror component rebuilds every extension, Vim's included, whenever its onChange or basicSetup changes
  // identity, so both stay the same from one keystroke to the next.
  const onChange = useCallback((value: string) => {
    setMarkdown(value);
    typed();
  }, [setMarkdown, typed]);
  const basicSetup = useMemo(() => ({
    lineNumbers: settings.lineNumbers,
    foldGutter: settings.lineNumbers,
    highlightActiveLine: settings.highlightActiveLine,
    bracketMatching: false,
    autocompletion: false,
    highlightSelectionMatches: false,
  }), [settings.lineNumbers, settings.highlightActiveLine]);

  if (note === null) {
    return (
      <div className="py-12">
        <Empty reason="empty">
          <EmptyIcon icon={Document} />
          <EmptyHeader>
            <EmptyTitle>Note not found</EmptyTitle>
            <EmptyDescription>
              No note with this link is saved on this device.
              <Unauthenticated> If you saved it to your account, <Link href={signInHref(`/${id}`)}>sign in</Link> to open it.</Unauthenticated>
            </EmptyDescription>
          </EmptyHeader>
          <EmptyContent>
            <Link href="/new" className={buttonVariants({ variant: "secondary" })}>New note</Link>
          </EmptyContent>
        </Empty>
      </div>
    );
  }

  if (!note) {
    return loadError ? (
      <div className="py-12">
        <Alert status="fail">
          <AlertTitle>Note didn’t open</AlertTitle>
          <AlertDescription>{loadError}</AlertDescription>
        </Alert>
      </div>
    ) : null;
  }

  return (
    <div
      className="editor-shell flex flex-1 flex-col text-(length:--editor-font-size)"
      style={{ "--editor-font-size": `${settings.fontSize}px` } as CSSProperties}
    >
      <WelcomeDialog />
      <p id={TAB_FOCUS_HINT_ID} className="sr-only">{TAB_FOCUS_HINT}</p>
      <NoteLayout
        commandLine={setCommandLine}
        lastEdited={note?.updatedAt}
        cloudStatus={note?.cloudStatus}
        uploadStatus={uploadStatus}
        noteId={noteId}
        prepareConnect={prepareConnect}
        preview={preview}
        vimMode={settings.vimMode ? vimMode : undefined}
        saveFailed={Boolean(saveError)}
      >
        {saveError && (
          <Alert status="fail" className="mb-4">
            <AlertTitle>Not saved</AlertTitle>
            <AlertDescription>{saveError}</AlertDescription>
            <AlertAction>
              <Button size="sm" onClick={handleSave}>Retry</Button>
            </AlertAction>
          </Alert>
        )}
        <RecoveryNotice noteId={id} onAppend={appendKept} />
        {preview.open && <NotePreview text={note.content} />}
        <CodeMirror
          placeholder={emptyPlaceholder}
          className={preview.open ? "cm-container hidden" : "cm-container"}
          value={note?.content ?? ""}
          onChange={onChange}
          extensions={extensions}
          basicSetup={basicSetup}
          onCreateEditor={(view) => {
            viewRef.current = view;
            view.focus();
            const pos = view.state.doc.length;
            view.dispatch({
              selection: EditorSelection.cursor(pos),
              effects: EditorView.scrollIntoView(pos, { y: "center" }),
            });
            startInsertWhenEmpty(view);
            markEditorReady();
          }}
        />
      </NoteLayout>
    </div>
  );
});
