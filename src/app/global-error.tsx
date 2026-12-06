"use client";

import { useEffect } from "react";
import "@/components/sodium/styles.css";
import "./globals.css";
import DeadEndPage from "@/components/dead-end-page";
import { Button } from "@/components/sodium/ui/button";

// Replaces the root layout when it fails, so it brings its own document and styles. A full reload also recovers
// from a failed chunk load, which retrying the render would not.
export default function GlobalError({ error }: { error: Error & { digest?: string } }) {
  useEffect(() => console.error(error), [error]);

  return (
    <html lang="en">
      <body className="sodium">
        {/* React moves the title into the head. */}
        <title>Monotes didn’t load</title>
        <DeadEndPage
          reason="error"
          title="Monotes didn’t load"
          description="Something went wrong before the app could start. Reload the page to try again."
          action={<Button variant="secondary" onClick={() => window.location.reload()}>Reload page</Button>}
          code={error.digest}
        />
      </body>
    </html>
  );
}
