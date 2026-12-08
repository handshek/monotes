"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { startNewNote } from "@/lib/local-notes";
import { generateSlug } from "@/lib/ids";

/*
 * Open a new note. Nothing is saved until the person types, and the address is
 * chosen once per visit, so running the effect again (as StrictMode does)
 * starts the same note instead of another one.
 */
export default function NewNote() {
  const router = useRouter();
  const [slug] = useState(generateSlug);
  const [error, setError] = useState(false);

  useEffect(() => {
    let cancelled = false;
    void startNewNote(slug).then((started) => {
      if (cancelled) return;
      if (started) router.replace(`/${slug}`);
      else setError(true);
    });
    return () => {
      cancelled = true;
    };
  }, [router, slug]);

  return (
    <main className="flex min-h-dvh items-center justify-center bg-page text-text-1">
      <div className="flex flex-col items-center gap-4 text-center">
        {error ? (
          <>
            <p role="alert" className="type-body text-fail-text">Could not create note. Please try again.</p>
            <Link href="/" className="type-body-sm text-text-1 underline underline-offset-4">Back to notes</Link>
          </>
        ) : (
          <>
            <span aria-hidden="true" className="pending" />
            <p className="type-body text-text-2">Creating new note...</p>
          </>
        )}
      </div>
    </main>
  );
}
