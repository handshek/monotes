"use client";

import { useEffect } from "react";
import { hasStoredNotes, markReturningVisitor } from "@/lib/returning-visitor";

/*
 * Someone who wrote notes before the returning-visitor cookie existed lands
 * here once. If this browser holds notes, mark it and show their list.
 */
export function ReturningCheck() {
  useEffect(() => {
    if (window.location.pathname !== "/") return;
    void hasStoredNotes().then((hasNotes) => {
      if (!hasNotes) return;
      markReturningVisitor();
      window.location.replace("/");
    });
  }, []);
  return null;
}
