"use client";

import { useEffect, useState } from "react";
import { buttonVariants } from "@/components/sodium/ui/button";
import { CONTACT_EMAIL } from "@/config/site";
import { currentFeedbackMailto } from "@/lib/feedback";
import { cn } from "@/lib/sodium/utils";

/** Opens an email to the Monotes team, prefilled with the version, build and browser. */
export default function FeedbackLink({ className }: { className?: string }) {
  // The server can't know the browser, so the full link is filled in after mount.
  const [href, setHref] = useState(`mailto:${CONTACT_EMAIL}`);
  useEffect(() => setHref(currentFeedbackMailto()), []);

  return (
    <a
      href={href}
      className={cn(buttonVariants({ variant: "ghost", size: "sm" }), "w-full justify-start", className)}
    >
      Send feedback
    </a>
  );
}
