import Link from "next/link";
import { LegalLinks } from "@/components/legal/legal-links";

export default function LegalLayout({ children }: { children: React.ReactNode }) {
  return (
    <div className="flex min-h-dvh flex-col bg-page text-text-1">
      <header className="border-b border-line">
        <div className="mx-auto flex w-full max-w-measure items-center px-inset py-1">
          <Link href="/" className="inline-flex h-(--control) items-center type-label text-text-1 underline-offset-4 hover:underline">
            Monotes
          </Link>
        </div>
      </header>
      <main className="mx-auto w-full max-w-measure flex-1 px-inset py-10">{children}</main>
      <footer className="border-t border-line">
        <div className="mx-auto w-full max-w-measure px-inset py-2">
          <LegalLinks />
        </div>
      </footer>
    </div>
  );
}
