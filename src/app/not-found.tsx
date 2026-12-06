import type { Metadata } from "next";
import DeadEndPage from "@/components/dead-end-page";

export const metadata: Metadata = { title: "Page not found · Monotes" };

export default function NotFound() {
  return (
    <DeadEndPage
      reason="no-results"
      title="Page not found"
      description="No page or note lives at this address. Check the link, or go back to your notes."
    />
  );
}
