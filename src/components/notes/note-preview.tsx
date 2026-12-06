"use client";

import dynamic from "next/dynamic";

/* The Markdown renderer loads the first time a preview opens, so the editor's first load doesn't carry it. */
const NotePreview = dynamic(() => import("./markdown-preview"), { ssr: false });

export default NotePreview;
