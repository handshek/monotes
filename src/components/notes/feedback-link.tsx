"use client";

import { useSyncExternalStore } from "react";
import { buttonVariants } from "@/components/sodium/ui/button";
import { CONTACT_EMAIL } from "@/config/site";
import { currentFeedbackMailto } from "@/lib/feedback";
import { cn } from "@/lib/sodium/utils";

const subscribe = () => () => {};

/** Opens an email to the Monotes team, prefilled with the version, build and browser. */
export default function FeedbackLink({ className }: { className?: string }) {
  // The server can't know the browser, so its HTML has the bare address and the browser fills in the rest.
  const href = useSyncExternalStore(subscribe, currentFeedbackMailto, () => `mailto:${CONTACT_EMAIL}`);

  return (
    <a
      href={href}
      className={cn(buttonVariants({ variant: "ghost", size: "sm" }), "w-full justify-start", className)}
    >
      Send feedback
    </a>
  );
}
