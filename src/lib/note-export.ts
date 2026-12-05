import { strToU8, zipSync } from "fflate";
import { getDB, type NoteContent, type RecoveryRecord } from "./local-db";
import { listOwnerNotes } from "./local-notes";
import { noteTitle, UNTITLED_NOTE } from "./note-summary";

/** One Markdown file in an export, at a path inside the archive. */
export interface ExportFile {
  kind: "note" | "kept text";
  path: string;
  text: string;
  modifiedAt: number;
}

const KEPT_TEXT_FOLDER = "Kept text/";

// Characters Windows, macOS or Linux refuse in a file name, control characters,
// and invisible ones that reorder or hide the visible name. The joiner inside emoji stays.
const UNSAFE_CHARACTERS = /[<>:"/\\|?*\u0000-\u001f\u007f\u200b\u200c\u200e\u200f\u202a-\u202e\u2066-\u2069\ufeff]/g;
// Windows refuses these names whatever extension follows.
const RESERVED_NAME = /^(con|prn|aux|nul|com[1-9]|lpt[1-9])$/i;
const MAX_NAME_LENGTH = 80;
// A zip stores times as DOS dates; fflate writes years 1980 to 2099.
const EARLIEST_ZIP_TIME = new Date(1980, 0, 1).getTime();
const LATEST_ZIP_TIME = new Date(2099, 11, 31).getTime();

/* A note title as a file name every system accepts, without the extension. */
export function fileBaseName(title: string): string {
  const cleaned = title.normalize("NFC").replace(UNSAFE_CHARACTERS, " ").replace(/\s+/g, " ").trim();
  // Leading dots hide a file; trailing dots and spaces are dropped by Windows.
  const name = firstCharacters(cleaned, MAX_NAME_LENGTH).replace(/^[.\s]+|[.\s]+$/g, "");
  if (!name) return UNTITLED_NOTE;
  return RESERVED_NAME.test(name.split(".")[0]) ? `${name} note` : name;
}

/* Up to `count` characters as a reader sees them, so an emoji or an accented letter is never cut in half. */
function firstCharacters(text: string, count: number): string {
  const segments = Array.from(new Intl.Segmenter(undefined, { granularity: "grapheme" }).segment(text));
  return segments.slice(0, count).map(({ segment }) => segment).join("");
}

/* The first free path for a name. Case and Unicode form are ignored, as macOS and Windows ignore them. */
function claimPath(taken: Set<string>, folder: string, base: string): string {
  for (let copy = 1; ; copy++) {
    const path = `${folder}${copy === 1 ? base : `${base} (${copy})`}.md`;
    const key = path.toLowerCase();
    if (!taken.has(key)) {
      taken.add(key);
      return path;
    }
  }
}

/*
 * Every note with text as its own Markdown file, named by its title, then the
 * Kept text set aside for those notes, which clearing site data would lose too.
 */
export function buildExportFiles(notes: NoteContent[], keptText: RecoveryRecord[]): ExportFile[] {
  const taken = new Set<string>();
  const baseNames = new Map<string, string>();
  const files: ExportFile[] = [];
  for (const note of notes) {
    const base = fileBaseName(noteTitle(note.content));
    baseNames.set(note.id, base);
    if (!note.content.trim()) continue;
    files.push({ kind: "note", path: claimPath(taken, "", base), text: note.content, modifiedAt: note.updatedAt });
  }
  for (const kept of keptText) {
    const base = baseNames.get(kept.noteId);
    if (base === undefined || !kept.text.trim()) continue;
    files.push({ kind: "kept text", path: claimPath(taken, KEPT_TEXT_FOLDER, base), text: kept.text, modifiedAt: kept.createdAt });
  }
  return files;
}

export function zipFiles(files: ExportFile[]): Uint8Array<ArrayBuffer> {
  // fflate allocates the archive in a plain ArrayBuffer, never a shared one.
  return zipSync(
    Object.fromEntries(
      files.map((file) => [
        file.path,
        [strToU8(file.text), { mtime: Math.min(Math.max(file.modifiedAt, EARLIEST_ZIP_TIME), LATEST_ZIP_TIME) }],
      ]),
    ),
  ) as Uint8Array<ArrayBuffer>;
}

/* The owner's notes and their Kept text. Other owners' notes on this device stay out (docs/adr/0001). */
export async function ownerExportFiles(owner: string): Promise<ExportFile[]> {
  const notes = await listOwnerNotes(owner);
  const keptText = await getDB().recoveries.where("noteId").anyOf(notes.map((note) => note.id)).sortBy("createdAt");
  return buildExportFiles(notes, keptText);
}

export function exportArchiveName(): string {
  const now = new Date();
  const day = [now.getFullYear(), now.getMonth() + 1, now.getDate()].map((part) => String(part).padStart(2, "0"));
  return `monotes-notes-${day.join("-")}.zip`;
}

export function noteFileName(content: string): string {
  return `${fileBaseName(noteTitle(content))}.md`;
}

export function downloadNote(content: string) {
  downloadFile(noteFileName(content), content, "text/markdown;charset=utf-8");
}

export function downloadFile(name: string, data: string | Uint8Array<ArrayBuffer>, type: string) {
  const url = URL.createObjectURL(new Blob([data], { type }));
  const link = document.createElement("a");
  link.href = url;
  link.download = name;
  document.body.append(link);
  link.click();
  link.remove();
  // Some browsers start reading the file after click returns.
  setTimeout(() => URL.revokeObjectURL(url), 60_000);
}
