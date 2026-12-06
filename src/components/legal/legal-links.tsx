import Link from "next/link";
import { cn } from "@/lib/sodium/utils";

export function LegalLinks({ className }: { className?: string }) {
  return (
    <nav aria-label="Legal" className={cn("flex gap-4 type-label-sm", className)}>
      <Link href="/privacy" className="inline-flex h-(--control) items-center text-text-2 underline underline-offset-4 hover:text-text-1">
        Privacy
      </Link>
      <Link href="/terms" className="inline-flex h-(--control) items-center text-text-2 underline underline-offset-4 hover:text-text-1">
        Terms
      </Link>
    </nav>
  );
}
