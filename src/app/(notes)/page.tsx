import Link from "next/link";
import Navbar from "@/app/(notes)/navbar";
import PageThumbBar from "@/components/notes/page-thumb-bar";
import NotesSearchList from "./notes-search-list";

/* Returning visitors and signed-in people see this list at `/`; first-time visitors get the landing page (see src/proxy.ts). */
export default function NotesHome() {
  return (
    // On a phone the bar at the bottom takes the top bar's place (see page-thumb-bar).
    <div data-slot="app-page" className="min-h-dvh bg-page text-text-1">
      <Navbar />
      <main data-slot="page-body" className="mx-auto flex w-full max-w-224 flex-col gap-8 px-4 pt-20 pb-10">
        <h1 className="type-title">Monotes</h1>
        <NotesSearchList />
        <p className="type-caption text-text-2">
          <Link href="/about" className="underline underline-offset-4">
            About Monotes
          </Link>
        </p>
      </main>
      <PageThumbBar />
    </div>
  );
}
