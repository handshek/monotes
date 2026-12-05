"use client";

import { useCallback, useEffect, useMemo, useRef, type CSSProperties } from "react";
import CodeMirror, { EditorSelection } from "@uiw/react-codemirror";
import { markdown } from "@codemirror/lang-markdown";
import { EditorView, keymap } from "@codemirror/view";
import { EditorState } from "@codemirror/state";
import { vim } from "@replit/codemirror-vim";
import { toast } from "@/components/sodium/ui/toast";
import { editorThemeExtensions, notePlaceholder } from "./notes-theme";
import { Unauthenticated } from "convex/react";
import { useRouter } from "next/navigation";
import { useLocalNote } from "@/hooks/useLocalNote";
import { useVimCommands } from "@/hooks/useVimCommands";
import { useNotePreview } from "@/hooks/useNotePreview";
import { getNote } from "@/lib/local-notes";
import { useUploadQueue, useUploadStatus } from "@/contexts/upload-queue-context";
import { keepCursorOnCloudText } from "@/lib/cloud-text-extension";
import NotesMetadataBar from "./notes-metadata-bar";
import RecoveryNotice from "./recovery-notice";
import WelcomeDialog from "./welcome-dialog";
import NotePreview from "./note-preview";
import { useEditorSettings } from "@/contexts/editor-settings-context";
import { useDistractionFree } from "@/contexts/distraction-free-context";
import { Alert, AlertAction, AlertDescription, AlertTitle } from "@/components/sodium/ui/alert";
import { Button } from "@/components/sodium/ui/button";
import { Document } from "@/components/sodium/icon";
import { Empty, EmptyContent, EmptyDescription, EmptyHeader, EmptyIcon, EmptyTitle } from "@/components/sodium/ui/empty-state";

interface NotesEditorProps {
  noteId: string;
}

export default function NotesEditor({ noteId }: NotesEditorProps) {
  const id = noteId ?? "local-default";
  const { note, setMarkdown, saveNow, saveError, replacedRevision, loadError } = useLocalNote(id);
  const queue = useUploadQueue();
  const uploadStatus = useUploadStatus(id);
  const router = useRouter();
  const { settings } = useEditorSettings();
  const { triggerDistraction } = useDistractionFree();
  const viewRef = useRef<EditorView | null>(null);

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
  const focusEditor = useCallback(() => viewRef.current?.focus(), []);
  const preview = useNotePreview({ noteId: id, focusEditor, save: handleSave });

  // Built in the browser only: the placeholder is a DOM element (see notePlaceholder).
  const emptyPlaceholder = useMemo(
    () => (typeof document === "undefined" ? "Start typing" : notePlaceholder()),
    [],
  );

  const extensions = useMemo(() => {
    const exts = [
      markdown(),
      keepCursorOnCloudText,
      ...editorThemeExtensions(),
      EditorView.scrollMargins.of(() => ({ top: 200, bottom: 200 })),
      keymap.of([{ key: "Mod-s", run: handleSave, preventDefault: true }]),
      EditorState.tabSize.of(settings.tabSize),
    ];

    if (settings.vimMode) {
      exts.push(vim());
    }

    return exts;
  }, [handleSave, settings.vimMode, settings.tabSize]);

  if (note === null) {
    return (
      <div className="py-12">
        <Empty reason="empty">
          <EmptyIcon icon={Document} />
          <EmptyHeader>
            <EmptyTitle>Note not found</EmptyTitle>
            <EmptyDescription>This note doesn’t exist locally. Create a new one instead.</EmptyDescription>
          </EmptyHeader>
          <Unauthenticated>
            <EmptyContent>
              <Button variant="secondary" onClick={() => router.push("/signin")}>Sign in</Button>
            </EmptyContent>
          </Unauthenticated>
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
      className="editor-shell text-(length:--editor-font-size)"
      style={{ "--editor-font-size": `${settings.fontSize}px` } as CSSProperties}
    >
      <WelcomeDialog />
      <div className="py-12">
        <NotesMetadataBar
          lastEdited={note?.updatedAt}
          cloudStatus={note?.cloudStatus}
          uploadStatus={uploadStatus}
          noteId={noteId}
          prepareConnect={prepareConnect}
          preview={preview}
        />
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
          onChange={(value) => {
            setMarkdown(value);
            triggerDistraction();
          }}
          extensions={extensions}
          basicSetup={{
            lineNumbers: settings.lineNumbers,
            foldGutter: settings.lineNumbers,
            highlightActiveLine: settings.highlightActiveLine,
            bracketMatching: false,
            autocompletion: false,
            highlightSelectionMatches: false,
          }}
          onCreateEditor={(view) => {
            viewRef.current = view;
            view.focus();
            const pos = view.state.doc.length;
            view.dispatch({
              selection: EditorSelection.cursor(pos),
              effects: EditorView.scrollIntoView(pos, { y: "center" }),
            });
          }}
        />
      </div>
    </div>
  );
}
