"use client";

import { useEffect } from "react";
import Link from "next/link";
import DeadEndPage from "@/components/dead-end-page";
import { Button } from "@/components/sodium/ui/button";

export default function ErrorPage({ error, reset }: { error: Error & { digest?: string }; reset: () => void }) {
  useEffect(() => console.error(error), [error]);

  return (
    <DeadEndPage
      reason="error"
      title="This page didn’t load"
      description={<>Something went wrong while showing this page. Try again, or <Link href="/">go back to your notes</Link>.</>}
      action={<Button variant="secondary" onClick={reset}>Try again</Button>}
      code={error.digest}
    />
  );
}
