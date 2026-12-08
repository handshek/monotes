"use client";

import dynamic from "next/dynamic";

/* The Markdown renderer stays out of the editor's first load: it loads once the page is idle, or when a preview opens first. */
// One loader for both: an import written inside dynamic() resolves to other chunks than the same import elsewhere,
// so a preload through a second import() would fetch files the preview never asks for.
const loadMarkdownPreview = () => import("./markdown-preview");
const NotePreview = dynamic(loadMarkdownPreview, { ssr: false });

/* Fetches the renderer ahead of the first preview, so it is cached for offline use. */
export function preloadNotePreview() {
  void loadMarkdownPreview();
}

export default NotePreview;
