"use client";

import { useMemo } from "react";
import { useConvex } from "convex/react";
import { useUploadQueue } from "@/contexts/upload-queue-context";
import { convexAccountTrash, NoteTrash } from "@/lib/trash";

/* The Trash for notes on this device and in the signed-in account. */
export function useNoteTrash() {
  const convex = useConvex();
  const queue = useUploadQueue();
  return useMemo(() => new NoteTrash(convexAccountTrash(convex), queue), [convex, queue]);
}
