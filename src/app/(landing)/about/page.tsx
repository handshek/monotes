import type { Metadata } from "next";
import Link from "next/link";
import type { ReactNode } from "react";
import ThemeToggeler from "@/components/theme-toggeler";
import { CONTACT_EMAIL } from "@/config/site";
import { SITE_DESCRIPTION as SUMMARY, SITE_PROMISE as PROMISE } from "@/lib/site";
import { AsciiField } from "./ascii-field";
import { Band, Column, Junction } from "./band";
import { DemoVideo } from "./demo-video";
import { LinkButton } from "./link-button";
import { LiveNote } from "./live-note";
import { ReturningCheck } from "./returning-check";
import { VimKeys } from "./vim-keys";

// The root layout's title and description already describe this page; it is the landing page at `/`.
export const metadata: Metadata = {
  alternates: { canonical: "/" },
};

const facts = [
  { label: "To start", value: "No account" },
  { label: "Keys", value: "Vim, on by default" },
  { label: "Offline", value: "Starts and edits" },
  { label: "Agents", value: "Claude Code, Codex, Cursor" },
];

const PLAN_FILE = `you ──save──▶ PLAN.md ◀──save── agent
                 │
          last save wins
       which lines changed?`;

const LIVE_NOTE = `you ───type─────┐
                ├──▶ release-plan.md
agent ─replace──┘      merged · v42
                       labelled · restorable`;

const steps = [
  {
    title: "Allow agents on a note",
    body: "Sign in with Google, open the note and choose Agent access. Only that note goes live; the rest stay put.",
    code: "Agent access → Allow",
  },
  {
    title: "Paste the setup message",
    body: "Pick your agent and whether it can edit. The message carries a code that works once, for 10 minutes. Nothing to install.",
    code: "setup code · once · 10 min",
  },
  {
    title: "Keep typing",
    body: "Its edits land in your editor under its name while you write. Every one is a version you can restore.",
    code: "[claude-code] merged",
  },
];

const features: { title: string; body: string; art: string }[] = [
  {
    title: "Vim that is really Vim",
    body: "Motions, counts, visual block, registers and :w, with a block cursor in a font where every character is the same width. Off in Settings if you prefer.",
    art: `## Rollout
- Beta for 50█people
──────────────────────────
NORMAL   ciw  dap  <C-v>  :w`,
  },
  {
    title: "Edits merge, stale ones bounce",
    body: "An agent edit that misses your recent typing merges. One that hits text you just changed is refused, and the agent reads the note again.",
    art: `agent edits untouched text
  └──▶ merged with your typing
agent edits text you changed
  └──▶ refused · reads again`,
  },
  {
    title: "Every change kept",
    body: "Changes lists each agent edit and saved version with who made it. Restore any of them in one step.",
    art: `v43  you          :w
v42  claude-code  ## Testing
v41  you          ## Rollout
──────────────────────────
restore v42 ←`,
  },
  {
    title: "Yours before it's anyone's",
    body: "Notes save in this browser with no sign-up. Sign in only to sync a note across devices or to connect an agent.",
    art: `this browser
┌────────────────────┐
│ ■■■■■■■■□□  notes  │  ✓ no account
└────────────────────┘  ✓ no server`,
  },
  {
    title: "Works on a plane",
    body: "After one visit, Monotes starts and edits offline. Synced notes catch up when you're back.",
    art: `online   ▂▄▆█  ──▶ synced
offline  ____  ──▶ keep typing
online   ▂▄▆█  ──▶ caught up`,
  },
  {
    title: "Find it, read it",
    body: "Search every note with Cmd K. Preview renders the Markdown: tables, task lists, code and links you can open.",
    art: `search ─ rollo█
  release-plan.md  ## Rollout
  q3-review.md     rollout dates
──────────────────────────
- [x] tables  - [x] tasks`,
  },
];

const faqs: { question: string; answer: ReactNode }[] = [
  {
    question: "Why not a PLAN.md in my repo?",
    answer:
      "A file works when you take turns. Here you keep typing while the agent edits, and its edits are labelled and restorable. The note isn't tied to one repo or branch, so a connected agent can open it from any project.",
  },
  {
    question: "Which agents work?",
    answer:
      "Coding agents that follow written instructions and make web requests from a terminal: Claude Code, Codex and Cursor. Monotes never runs or messages your agent; you keep talking to it in its own window.",
  },
  {
    question: "Do I need an account?",
    answer: "Not to write. Sign in with Google to sync a note across devices or to let an agent work on it.",
  },
  {
    question: "Is it encrypted?",
    answer:
      "Not end to end. Local only notes never leave your device. Synced and connected notes are stored on Monotes's backend, where they are not end-to-end encrypted.",
  },
  {
    question: "Do I have to use Vim?",
    answer: "No. Turn it off in Settings under Editor. Touch devices use ordinary text input.",
  },
  {
    question: "What are the limits?",
    answer: (
      <>
        A synced or connected note holds 200,000 characters; an account holds 1,000 notes. Up to 20 connected agents.
        Full edit history for 30 days, then one saved version a day for a year. Clearing this site&apos;s data deletes
        Local only notes.
      </>
    ),
  },
];

function StartLink() {
  return (
    <LinkButton href="/new" size="lg">
      Start a note (no sign-up)
    </LinkButton>
  );
}

/* A band's heading row: the title on the left, a sentence on the right on wide screens. */
function BandHead({ id, title, children }: { id: string; title: string; children?: ReactNode }) {
  return (
    <div className="grid gap-3 p-6 md:grid-cols-2 md:gap-8 md:p-10">
      <h2 id={id} className="type-title text-balance">
        {title}
      </h2>
      {children && <p className="max-w-measure self-end type-body text-text-2">{children}</p>}
    </div>
  );
}

/* Cells joined by 1px rules: the line colour shows through a 1px gap between page-coloured cells. */
const ruledGrid = "grid gap-px border-t border-line bg-line";

function Art({ children }: { children: string }) {
  return (
    <pre aria-hidden="true" className="overflow-hidden type-code-sm whitespace-pre text-text-2">
      {children}
    </pre>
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
            <Link href="#how-it-works" className="hidden px-3 type-label-sm text-text-2 hover:text-text-1 md:inline">
              How it works
            </Link>
            <Link href="/agents" className="hidden px-3 type-label-sm text-text-2 hover:text-text-1 md:inline">
              Agent docs
            </Link>
            <LinkButton href="/signin" variant="ghost">
              Sign in
            </LinkButton>
            <ThemeToggeler />
          </nav>
        </Column>
      </header>

      <main>
        <Band index="01" aria-labelledby="hero-title">
          <div className="flex flex-col gap-6 px-6 py-12 md:px-10 md:py-20">
            <h1 id="hero-title" className="type-title text-balance md:type-display">
              {PROMISE}
            </h1>
            <div className="flex items-end justify-between gap-8">
              <div className="flex flex-col gap-6">
                <p className="max-w-measure type-body text-text-2">{SUMMARY}</p>
                <div className="flex flex-wrap items-center gap-2">
                  <StartLink />
                  <LinkButton href="#demo" variant="secondary" size="lg">
                    See an agent edit live
                  </LinkButton>
                </div>
                <p className="type-caption text-text-3">Notes stay in this browser until you choose to sync one.</p>
              </div>
              <div className="hidden lg:block">
                <VimKeys />
              </div>
            </div>
          </div>
        </Band>

        <Band aria-label="A note being edited by a person and an agent">
          <LiveNote />
        </Band>

        <Band aria-label="At a glance">
          <dl className="grid grid-cols-2 gap-px bg-line md:grid-cols-4">
            {facts.map((fact) => (
              <div key={fact.label} className="flex flex-col gap-1 bg-page px-4 py-4 md:px-6">
                <dt className="type-micro text-text-3">{fact.label}</dt>
                <dd className="type-code-sm text-text-1">{fact.value}</dd>
              </div>
            ))}
          </dl>
        </Band>

        <Band index="02" aria-labelledby="turns-title">
          <BandHead id="turns-title" title="Stop taking turns with your agent">
            A plan in chat goes stale the moment either of you changes it. A plan file makes you take turns, and whoever
            saves last wins.
          </BandHead>
          <div className={`${ruledGrid} md:grid-cols-2`}>
            <figure className="flex flex-col gap-4 bg-page p-6 md:p-10">
              <figcaption className="flex flex-col gap-1">
                <span className="type-label-sm text-text-3">A plan file</span>
                <span className="type-body-sm text-text-2">You save, it saves, one of you loses an edit.</span>
              </figcaption>
              <Art>{PLAN_FILE}</Art>
            </figure>
            <figure className="flex flex-col gap-4 bg-page p-6 md:p-10">
              <figcaption className="flex flex-col gap-1">
                <span className="type-label-sm text-text-1">A Monotes note</span>
                <span className="type-body-sm text-text-2">You both type. Its edits merge with yours, under its name.</span>
              </figcaption>
              <Art>{LIVE_NOTE}</Art>
            </figure>
          </div>
        </Band>

        <Band index="03" id="how-it-works" aria-labelledby="how-title" className="scroll-mt-4">
          <BandHead id="how-title" title="Connect an agent in a minute">
            One note at a time, from the agent you already use. Nothing to install or restart.
          </BandHead>
          <ol className={`${ruledGrid} md:grid-cols-3`}>
            {steps.map((step, index) => (
              <li key={step.title} className="relative flex flex-col gap-3 bg-page p-6 md:p-8">
                {index > 0 && (
                  <span
                    aria-hidden="true"
                    className="absolute top-0 left-1/2 flex -translate-x-1/2 -translate-y-1/2 bg-page px-1 type-code-sm text-text-3 md:top-1/2 md:left-0"
                  >
                    <span className="md:hidden">↓</span>
                    <span className="hidden md:inline">→</span>
                  </span>
                )}
                <span className="type-code text-text-3">0{index + 1}</span>
                <h3 className="type-heading-sm">{step.title}</h3>
                <p className="type-body-sm text-text-2">{step.body}</p>
                <code className="mt-auto w-fit border border-line bg-well px-2 py-1 type-code-sm text-text-1">{step.code}</code>
              </li>
            ))}
          </ol>
        </Band>

        <Band index="04" aria-labelledby="features-title">
          <BandHead id="features-title" title="A notepad first, an agent's notepad too" />
          <ul className={`${ruledGrid} md:grid-cols-2 lg:grid-cols-3`}>
            {features.map((feature) => (
              <li key={feature.title} className="flex flex-col gap-5 bg-page p-6 md:p-8">
                {/* Five lines tall at most, so every title in a row starts at the same height. */}
                <div className="min-h-20">
                  <Art>{feature.art}</Art>
                </div>
                <div className="flex flex-col gap-2 border-t border-line-faint pt-5">
                  <h3 className="type-heading-sm">{feature.title}</h3>
                  <p className="type-body-sm text-text-2">{feature.body}</p>
                </div>
              </li>
            ))}
          </ul>
        </Band>

        <Band index="05" id="demo" aria-labelledby="demo-title" className="scroll-mt-4">
          <BandHead id="demo-title" title="See an agent edit live">
            A person types in Vim at the end of the note while Claude Code replaces the Testing section. Recorded by the
            app&apos;s own collaboration test.
          </BandHead>
          <div className="border-t border-line">
            <DemoVideo />
          </div>
        </Band>

        <Band index="06" id="questions" aria-labelledby="questions-title" className="scroll-mt-4">
          <BandHead id="questions-title" title="Questions" />
          <div className={`${ruledGrid} md:grid-cols-2`}>
            {faqs.map((faq) => (
              <div key={faq.question} className="flex flex-col gap-2 bg-page p-6 md:p-8">
                <h3 className="type-heading-sm">{faq.question}</h3>
                <p className="type-body-sm text-text-2">{faq.answer}</p>
              </div>
            ))}
          </div>
        </Band>

        <Band index="07" aria-labelledby="start-title">
          <div className="border-b border-line px-4 py-8 md:px-10 md:py-12">
            <AsciiField />
          </div>
          <div className="flex flex-col items-start gap-6 p-6 md:flex-row md:items-center md:justify-between md:p-10">
            <h2 id="start-title" className="type-title text-balance">
              Write the plan. Let the agent help.
            </h2>
            <StartLink />
          </div>
        </Band>
      </main>

      <footer className="border-y border-line px-3 md:px-6">
        <Column>
          <Junction />
          <Junction edge="bottom" />
          <div className="grid gap-px bg-line sm:grid-cols-3">
            <div className="flex flex-col gap-3 bg-page p-6 md:p-8">
              <span className="type-code text-text-1">
                monotes<span aria-hidden="true">█</span>
              </span>
              <p className="type-caption text-text-2">A Vim notepad your coding agent can edit while you type.</p>
            </div>
            <FooterColumn title="Product">
              <FooterLink href="/new">Start a note</FooterLink>
              <FooterLink href="/signin">Sign in</FooterLink>
              <FooterLink href="#how-it-works">How it works</FooterLink>
            </FooterColumn>
            <FooterColumn title="Agents">
              <FooterLink href="/agents">Agent docs</FooterLink>
              <FooterLink href="#demo">Watch the demo</FooterLink>
              <FooterLink href="#questions">Questions</FooterLink>
            </FooterColumn>
          </div>
          <div className="flex flex-col gap-2 border-t border-line p-6 type-caption text-text-2 md:px-8">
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
    <div className="flex flex-col gap-4 bg-page p-6 md:p-8">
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
