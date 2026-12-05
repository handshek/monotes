"use client";

import Link from "next/link";
import type { ReactNode } from "react";
import { buttonVariants } from "@/components/sodium/ui/button";
import {
  Empty,
  EmptyCode,
  EmptyContent,
  EmptyDescription,
  EmptyHeader,
  EmptyIcon,
  EmptyTitle,
  type EmptyReason,
} from "@/components/sodium/ui/empty-state";

interface DeadEndPageProps {
  reason: EmptyReason;
  title: string;
  description: ReactNode;
  /** The one way out. Defaults to a link back to the notes. */
  action?: ReactNode;
  /** The error's digest, for a bug report. */
  code?: string;
}

/** A whole page that has nothing to show: says why, and offers one way back to the notes. */
export default function DeadEndPage({ reason, title, description, action, code }: DeadEndPageProps) {
  return (
    <div className="flex min-h-dvh justify-center bg-page px-4 py-16 text-text-1">
      <Empty reason={reason} className="h-fit max-w-(--overlay-lg)">
        <EmptyIcon />
        <EmptyHeader>
          {/* The page's only heading, so it reads as level 1. */}
          <EmptyTitle aria-level={1}>{title}</EmptyTitle>
          <EmptyDescription>{description}</EmptyDescription>
          {code && (
            <EmptyDescription>
              Error ID <EmptyCode>{code}</EmptyCode>
            </EmptyDescription>
          )}
        </EmptyHeader>
        <EmptyContent>{action ?? <GoToNotes />}</EmptyContent>
      </Empty>
    </div>
  );
}

function GoToNotes() {
  return (
    <Link href="/" className={buttonVariants({ variant: "secondary" })}>
      Go to notes
    </Link>
  );
}
