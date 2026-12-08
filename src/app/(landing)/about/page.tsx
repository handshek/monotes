import type { Metadata } from "next";
import Image from "next/image";
import Link from "next/link";
import type { ReactNode } from "react";
import ThemeToggeler from "@/components/theme-toggeler";
import { CONTACT_EMAIL } from "@/config/site";
import { SITE_DESCRIPTION as SUMMARY, SITE_PROMISE as PROMISE } from "@/lib/site";
import { cn } from "@/lib/sodium/utils";
import { Band, Column, Junction } from "./band";
import { LinkButton } from "./link-button";
import { ReturningCheck } from "./returning-check";

// The root layout's title and description already describe this page; it is the landing page at `/`.
export const metadata: Metadata = {
  alternates: { canonical: "/" },
};

const facts = ["No sign-up", "Saves every keystroke", "Works offline", "Vim optional"];

type Cell = { title: string; body: string };

const reasons: Cell[] = [
  {
    title: "Ideas shouldn't die in a scratch file.",
    body: "Quick thoughts end up in untitled tabs, sticky notes and files you never find again. Monotes keeps them in one place, and ⌘K finds any of them.",
  },
  {
    title: "Your hands already know how to edit.",
    body: "If you live in a code editor, Vim motions and an even monospace page just work. If you don't, it's a clean page that types like any other.",
  },
  {
    title: "Small on purpose.",
    body: "Built by one developer for daily use. It tells you exactly what it stores, keeps your words safe, and lets you take everything with you.",
  },
];

const features: Cell[] = [
  {
    title: "Type the way you like.",
    body: "Vim for keyboard people, switched off in one click for everyone else.",
  },
  {
    title: "Never press save.",
    body: "Every keystroke is saved in your browser, even with no connection.",
  },
  {
    title: "Find anything.",
    body: "⌘K searches every note by title and text.",
  },
  {
    title: "Never lose words.",
    body: "Deleted notes wait 30 days in Trash. If two edits clash, both versions are kept for you to choose.",
  },
  {
    title: "On all your computers.",
    body: "Sign in and sync only the notes you choose. The rest stay on this device.",
  },
  {
    title: "Take it with you.",
    body: "Download a note as Markdown, or everything as a ZIP. Share links are coming soon.",
  },
];

const faqs: Cell[] = [
  {
    title: "I'm not a developer. Is this for me?",
    body: "Yes. Turn Vim off and it's a fast, clean notepad. The editor feel is just fewer buttons and nothing in your way.",
  },
  {
    title: "What's Vim, and do I need it?",
    body: "Vim is a set of keyboard shortcuts programmers use to edit text quickly. It's on by default on computers and off on phones. You never need it.",
  },
  {
    title: "Do I need an account?",
    body: "No. Open the page and type. Sign in only if you want a note on more than one computer.",
  },
  {
    title: "What if I clear my browser data?",
    body: "Notes kept only in this browser are deleted with it. Sync the ones that matter, or download everything as a ZIP first.",
  },
  {
    title: "Does it work without internet?",
    body: "Yes. It opens, saves and searches offline, and syncs when you're back online.",
  },
  {
    title: "Can I get my notes out?",
    body: "Any time: one note as Markdown, or all of them as a ZIP.",
  },
];

const SHOT_ALT =
  "The Monotes editor: a note titled Ideas with a short list, from fixing the bike at the weekend to caching search results per device.";

function OpenLink() {
  return (
    <LinkButton href="/new" size="lg">
      Open a blank note <span aria-hidden="true">→</span>
    </LinkButton>
  );
}

function NavLink({ href, children }: { href: string; children: ReactNode }) {
  return (
    <Link href={href} className="hidden px-3 type-label-sm text-text-2 hover:text-text-1 md:inline">
      {children}
    </Link>
  );
}

/*
 * The page has two kinds of line. Solid faint ones are the sheet itself: the
 * rails and each band's rule. Dashed ones divide what is inside a band.
 */
const dashed = "border-dashed border-line";

/*
 * Cells divided by dashed rules. Every cell draws its right and bottom edge one
 * pixel outside its track, so neighbours share a line and the grid's own right
 * and bottom edges are clipped away.
 */
function CellGrid({ cells, className, large }: { cells: Cell[]; className: string; large?: boolean }) {
  return (
    <ul className={cn("grid overflow-hidden border-t", dashed, className)}>
      {cells.map((cell) => (
        <li key={cell.title} className={cn("-me-px -mb-px flex flex-col gap-2 border-e border-b p-6 md:p-8", dashed)}>
          <h3 className={large ? "type-heading text-balance" : "type-heading-sm"}>{cell.title}</h3>
          <p className="type-body-sm text-text-2">{cell.body}</p>
        </li>
      ))}
    </ul>
  );
}

function BandTitle({ id, children }: { id: string; children: ReactNode }) {
  return (
    <h2 id={id} className="p-6 type-title text-balance md:px-8 md:py-10">
      {children}
    </h2>
  );
}

const themes = [
  { name: "light", only: "theme-light-only" },
  { name: "dark", only: "theme-dark-only" },
];

/* One screenshot of the editor per theme; globals.css shows the one that matches. */
function Shot({ name, width, height }: { name: string; width: number; height: number }) {
  return (
    <>
      {themes.map((theme) => (
        <Image
          key={theme.name}
          src={`/landing/${name}-${theme.name}.webp`}
          alt={SHOT_ALT}
          width={width}
          height={height}
          unoptimized
          className={cn("h-auto w-full", theme.only)}
        />
      ))}
    </>
  );
}

export default function LandingPage() {
  return (
    <div className="min-h-dvh overflow-x-clip bg-page text-text-1">
      <ReturningCheck />
      <header className="px-3 md:px-6">
        <Column className="flex h-14 items-center justify-between gap-2 px-4 md:px-6">
          <Link href="/" className="type-code text-text-1">
            monotes<span aria-hidden="true">█</span>
          </Link>
          <nav aria-label="Landing page" className="flex items-center gap-1">
            <NavLink href="#why">Why</NavLink>
            <NavLink href="#features">Features</NavLink>
            <NavLink href="#questions">Questions</NavLink>
            <LinkButton href="/signin" variant="ghost">
              Sign in
            </LinkButton>
            <ThemeToggeler />
          </nav>
        </Column>
      </header>

      <main>
        <Band index="01" aria-labelledby="hero-title">
          <div className="flex flex-col items-center gap-6 px-6 py-14 text-center md:px-10 md:py-24">
            <h1 id="hero-title" className="type-title text-balance md:type-display">
              {PROMISE}
            </h1>
            <p className="max-w-measure type-body text-pretty text-text-2">{SUMMARY}</p>
            <div className="flex flex-col items-center gap-3">
              <OpenLink />
              <p className="type-caption text-text-3">No sign-up. Your notes stay in this browser.</p>
            </div>
          </div>
        </Band>

        <Band aria-label="The editor">
          <div className="bg-panel p-3 md:p-10">
            <div className="border border-dashed border-mark bg-page">
              <div className="sm:hidden">
                <Shot name="editor-phone" width={1120} height={760} />
              </div>
              <div className="hidden sm:block">
                <Shot name="editor" width={2240} height={1280} />
              </div>
            </div>
          </div>
          <ul className={cn("grid grid-cols-2 overflow-hidden border-t md:grid-cols-4", dashed)}>
            {facts.map((fact) => (
              <li key={fact} className={cn("-me-px -mb-px border-e border-b px-4 py-4 text-center type-label-sm text-text-2", dashed)}>
                {fact}
              </li>
            ))}
          </ul>
        </Band>

        <Band index="02" id="why" aria-labelledby="why-title" className="scroll-mt-4">
          <BandTitle id="why-title">Why it exists</BandTitle>
          <CellGrid cells={reasons} className="md:grid-cols-3" large />
        </Band>

        <Band index="03" id="features" aria-labelledby="features-title" className="scroll-mt-4">
          <BandTitle id="features-title">Features</BandTitle>
          <CellGrid cells={features} className="sm:grid-cols-2 lg:grid-cols-3" />
        </Band>

        <Band index="04" aria-labelledby="developers-title" inner="bg-panel">
          <p className={cn("border-b px-6 py-3 type-label-sm text-text-3 md:px-8", dashed)}>For developers</p>
          <div className="grid gap-6 p-6 md:grid-cols-2 md:gap-8 md:px-8 md:py-10">
            <h2 id="developers-title" className="type-title text-balance">
              Works with coding agents too.
            </h2>
            <div className="flex flex-col items-start gap-5">
              <p className="max-w-measure type-body text-text-2">
                Connect a note to Claude Code, Codex or Grok Build. Their edits show up live, labelled with their name,
                and you can undo any of them.
              </p>
              <LinkButton href="/agents" variant="secondary">
                Agent docs <span aria-hidden="true">→</span>
              </LinkButton>
            </div>
          </div>
        </Band>

        <Band index="05" id="questions" aria-labelledby="questions-title" className="scroll-mt-4">
          <BandTitle id="questions-title">Questions</BandTitle>
          <CellGrid cells={faqs} className="md:grid-cols-2" />
        </Band>

        <Band index="06" aria-labelledby="start-title">
          <div className="flex flex-col items-center gap-6 px-6 py-14 text-center md:px-10 md:py-24">
            <div className="flex flex-col gap-3">
              <h2 id="start-title" className="type-title text-balance">
                It&apos;s one tab. Keep it open.
              </h2>
              <p className="type-body text-text-2">The next idea will need somewhere to land.</p>
            </div>
            <OpenLink />
          </div>
        </Band>
      </main>

      <footer className="border-y border-line-faint px-3 md:px-6">
        <Column>
          <Junction />
          <Junction edge="bottom" />
          <div className="grid overflow-hidden sm:grid-cols-3">
            <div className={cn("-me-px -mb-px flex flex-col gap-3 border-e border-b p-6 md:p-8", dashed)}>
              <span className="type-code text-text-1">
                monotes<span aria-hidden="true">█</span>
              </span>
              <p className="type-caption text-text-2">{PROMISE}</p>
            </div>
            <FooterColumn title="Product">
              <FooterLink href="/new">Open a blank note</FooterLink>
              <FooterLink href="/signin">Sign in</FooterLink>
              <FooterLink href="#features">Features</FooterLink>
            </FooterColumn>
            <FooterColumn title="More">
              <FooterLink href="#why">Why it exists</FooterLink>
              <FooterLink href="#questions">Questions</FooterLink>
              <FooterLink href="/agents">Agent docs</FooterLink>
            </FooterColumn>
          </div>
          <div className={cn("flex flex-col gap-2 border-t p-6 type-caption text-text-2 md:px-8", dashed)}>
            <p className="flex flex-wrap items-center gap-x-3 gap-y-1">
              <Link href="/privacy" className="text-text-1 underline underline-offset-4">
                Privacy
              </Link>
              <span aria-hidden="true" className="text-text-3">
                |
              </span>
              <Link href="/terms" className="text-text-1 underline underline-offset-4">
                Terms
              </Link>
              <span aria-hidden="true" className="text-text-3">
                |
              </span>
              <span>Feedback: {CONTACT_EMAIL}</span>
            </p>
            <p className="text-text-3">© 2026 Monotes</p>
          </div>
        </Column>
      </footer>
    </div>
  );
}

function FooterColumn({ title, children }: { title: string; children: ReactNode }) {
  return (
    <div className={cn("-me-px -mb-px flex flex-col gap-4 border-e border-b p-6 md:p-8", dashed)}>
      <h2 className="w-fit type-label-sm text-text-1 underline underline-offset-4">{title}</h2>
      <ul className="flex flex-col gap-2">{children}</ul>
    </div>
  );
}

function FooterLink({ href, children }: { href: string; children: ReactNode }) {
  return (
    <li>
      <Link href={href} className="type-body-sm text-text-2 hover:text-text-1">
        {children}
      </Link>
    </li>
  );
}
