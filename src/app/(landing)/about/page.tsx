import type { Metadata } from "next";
import Link from "next/link";
import type { ReactNode } from "react";
import { Frame, FrameHeader, FrameTitle, FrameValue } from "@/components/sodium/ui/frame";
import { DataList, DataListItem, DataListLabel, DataListValue } from "@/components/sodium/ui/data-list";
import ThemeToggeler from "@/components/theme-toggeler";
import { DemoVideo } from "./demo-video";
import { LinkButton } from "./link-button";
import { ReturningCheck } from "./returning-check";
import { SITE_DESCRIPTION as SUMMARY, SITE_PROMISE as PROMISE } from "@/lib/site";

// Replace with the real feedback address before launch.
const FEEDBACK_CONTACT = "[contact email]";

// The root layout's title and description already describe this page; it is the landing page at `/`.
export const metadata: Metadata = {
  alternates: { canonical: "/" },
};

const steps = [
  {
    title: "Allow agents on a note",
    body: "Sign in, open the note and choose Agent access. Monotes stores that one note in your account and switches it to live editing. Your other notes stay where they are.",
  },
  {
    title: "Paste the setup message into your agent",
    body: "Pick Claude Code, Codex or Cursor and whether it can read or edit. Monotes writes a message with a code that works once, for 10 minutes. Your agent uses it to save its own access file, then reads the note. Nothing to install or restart.",
  },
  {
    title: "Keep typing while its edits land",
    body: "Its edits appear in your editor, highlighted under its name. Changes lists every agent edit and saved version, and you can restore any of them.",
  },
];

const merges = [
  {
    agent: "Changes text you haven't touched since it read the note",
    result: "Merges with your typing",
  },
  {
    agent: "Changes text you edited after it read the note",
    result: "Refused; the agent reads the note again",
  },
];

const faqs: { question: string; answer: ReactNode }[] = [
  {
    question: "Why not a PLAN.md in my repo?",
    answer:
      "A file works when you and the agent take turns. In Monotes you keep typing in the same note while the agent edits it. Edits that don't touch your changes merge, and each one is labelled and saved as a version you can restore. The note isn't tied to one repo or branch either, so an agent you've given access can open it from any project. If taking turns in a file suits you, keep the file.",
  },
  {
    question: "Is it encrypted?",
    answer:
      "Not end to end. Local only notes never leave your device; they live in this browser's storage. Synced notes and notes you allow agents on are stored on Monotes's Convex backend, where they are not end-to-end encrypted.",
  },
  {
    question: "Which agents work?",
    answer:
      "Coding agents that follow written instructions and make web requests from a terminal, such as Claude Code, Codex (desktop or CLI) and Cursor. Ordinary chat apps don't. Monotes doesn't run, sign in to or message your agent; you keep giving it instructions in its own window.",
  },
  {
    question: "Do I need an account?",
    answer:
      "Not to write. Notes save in this browser with no sign-up. Sign in with Google to sync a note across devices or to let an agent work on it.",
  },
  {
    question: "Do I have to use Vim?",
    answer:
      "No. Vim keys are on by default with a keyboard; turn them off in Settings under Editor. Touch devices use ordinary text input.",
  },
];

const limits = [
  { label: "Synced or connected note length", value: "200,000 characters" },
  { label: "Cloud storage", value: "1,000 notes and 10 million characters per account" },
  { label: "Agent key requests", value: "120 a minute" },
  { label: "Connected agents", value: "20 per account" },
  { label: "Setup codes", value: "5 waiting, 30 an hour" },
  { label: "Edit history", value: "Kept in full for 30 days; older saved versions thinned to one a day, removed after a year" },
  { label: "Offline", value: "Edit offline once loaded; starting offline isn't supported" },
  { label: "Local only notes", value: "Clearing this site's data deletes them" },
];

function StartLink() {
  return (
    <LinkButton href="/new" size="lg">
      Start a note (no sign-up)
    </LinkButton>
  );
}

function Section({ id, title, children }: { id: string; title: string; children: ReactNode }) {
  return (
    <section id={id} aria-labelledby={`${id}-title`} className="flex scroll-mt-4 flex-col gap-6 border-t border-line py-12 md:py-16">
      <h2 id={`${id}-title`} className="type-heading">
        {title}
      </h2>
      {children}
    </section>
  );
}

export default function LandingPage() {
  return (
    <div className="min-h-dvh bg-page text-text-1">
      <ReturningCheck />
      <header className="border-b border-line">
        <div className="mx-auto flex w-full max-w-240 items-center justify-between gap-2 px-4 py-2 md:px-8">
          <Link href="/" className="type-code text-text-1">
            Monotes
          </Link>
          <div className="flex items-center gap-1">
            <LinkButton href="/signin" variant="ghost">
              Sign in
            </LinkButton>
            <ThemeToggeler />
          </div>
        </div>
      </header>

      <main className="mx-auto w-full max-w-240 px-4 md:px-8">
        <section aria-labelledby="hero-title" className="flex flex-col gap-6 py-12 md:py-20">
          <h1 id="hero-title" className="max-w-measure type-title md:type-display">
            {PROMISE}
          </h1>
          <p className="max-w-measure type-body text-text-2">{SUMMARY}</p>
          <div className="flex flex-wrap items-center gap-2">
            <StartLink />
            <LinkButton href="#demo" variant="secondary" size="lg">
              See an agent edit live
            </LinkButton>
          </div>
          <p className="max-w-measure type-caption text-text-2">
            Free during the beta. Writing needs no account; syncing and agent access need a Google sign-in.
          </p>
        </section>

        <Section id="demo" title="See an agent edit live">
          <Frame>
            <FrameHeader>
              <FrameTitle aria-level={3} className="type-code">
                Release plan
              </FrameTitle>
              <FrameValue meta>Recorded from the test suite</FrameValue>
            </FrameHeader>
            <DemoVideo />
          </Frame>
          <p className="max-w-measure type-body-sm text-text-2">
            A person types in Vim at the end of the note while Claude Code replaces the Testing section. The edit merges
            with the typing and is highlighted under the agent&apos;s name. Playwright recorded this from the app&apos;s
            collaboration test against a local backend, with the agent played by requests to the agent API.
          </p>
        </Section>

        <Section id="problem" title="Your plan and your agent drift apart">
          <div className="flex max-w-measure flex-col gap-4 type-body text-text-2">
            <p>
              You write a plan, hand it to a coding agent, and the work moves on without it. A plan pasted into chat is
              out of date the moment either of you changes it.
            </p>
            <p>
              Point the agent at a file instead and you take turns. Whoever saves last can overwrite the other, and
              nothing tells you which lines the agent changed.
            </p>
          </div>
        </Section>

        <Section id="how-it-works" title="How it works">
          <ol className="frame grid md:grid-cols-3">
            {steps.map((step, index) => (
              <li
                key={step.title}
                className="flex gap-3 p-inset not-first:border-t not-first:border-line md:not-first:border-t-0 md:not-first:border-s"
              >
                <span aria-hidden="true" className="type-code text-text-2">
                  {index + 1}
                </span>
                <div className="flex min-w-0 flex-col gap-2">
                  <h3 className="type-heading-sm">{step.title}</h3>
                  <p className="type-body-sm text-text-2">{step.body}</p>
                </div>
              </li>
            ))}
          </ol>
          <Frame aria-labelledby="merge-title">
            <FrameHeader>
              <FrameTitle id="merge-title" aria-level={3}>How an agent edit meets your typing</FrameTitle>
            </FrameHeader>
            <dl className="grid md:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]">
              {merges.map((merge) => (
                <div
                  key={merge.agent}
                  className="col-span-full grid gap-1 p-inset not-first:border-t not-first:border-line md:grid-cols-subgrid md:gap-6"
                >
                  <dt className="type-body-sm text-text-1">{merge.agent}</dt>
                  <dd className="type-body-sm text-text-2">{merge.result}</dd>
                </div>
              ))}
            </dl>
          </Frame>
        </Section>

        <Section id="questions" title="Questions">
          <div className="flex flex-col">
            {faqs.map((faq) => (
              <div key={faq.question} className="flex flex-col gap-2 border-t border-line-faint py-5 first:border-t-0 first:pt-0">
                <h3 className="type-heading-sm">{faq.question}</h3>
                <p className="max-w-measure type-body text-text-2">{faq.answer}</p>
              </div>
            ))}
          </div>
        </Section>

        <Section id="beta" title="Free while in beta">
          <p className="max-w-measure type-body text-text-2">
            Monotes costs nothing during the beta. These limits apply today.
          </p>
          <DataList variant="framed" aria-label="Beta limits">
            {limits.map((limit) => (
              <DataListItem key={limit.label}>
                <DataListLabel>{limit.label}</DataListLabel>
                <DataListValue prose>{limit.value}</DataListValue>
              </DataListItem>
            ))}
          </DataList>
          <div>
            <StartLink />
          </div>
        </Section>
      </main>

      <footer className="border-t border-line">
        <div className="mx-auto flex w-full max-w-240 flex-wrap items-center gap-x-6 gap-y-2 px-4 py-6 type-caption text-text-2 md:px-8">
          <span className="text-text-1">Monotes</span>
          <Link href="/privacy" className="underline underline-offset-4">
            Privacy
          </Link>
          <Link href="/terms" className="underline underline-offset-4">
            Terms
          </Link>
          <span>Feedback: {FEEDBACK_CONTACT}</span>
        </div>
      </footer>
    </div>
  );
}
