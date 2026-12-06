import type { Metadata } from "next";
import Link from "next/link";
import { MAX_CONNECTIONS_PER_USER, MAX_PAIRINGS_PER_HOUR, MAX_PENDING_PAIRINGS, RATE_LIMIT_PER_WINDOW } from "../../../convex/lib/agentAuth";
import { MAX_NOTE_CHARS } from "../../../convex/lib/collabCore";

export const metadata: Metadata = {
  title: "Coding agents",
  description:
    "How a coding agent such as Claude Code, Codex or Cursor connects to a Monotes note, what it can reach, and how to remove it.",
};

/* Long-form explanation for people deciding whether to connect an agent. Every claim here is checked against convex/ and public/agent-skill/SKILL.md. */

function Section({ id, title, children }: { id: string; title: string; children: React.ReactNode }) {
  return (
    <section aria-labelledby={id} className="flex flex-col gap-3 type-body text-text-2">
      <h2 id={id} className="type-heading-sm text-text-1">
        {title}
      </h2>
      {children}
    </section>
  );
}

function List({ ordered, children }: { ordered?: boolean; children: React.ReactNode }) {
  const Tag = ordered ? "ol" : "ul";
  return <Tag className={`flex flex-col gap-2 ps-6 ${ordered ? "list-decimal" : "list-disc"}`}>{children}</Tag>;
}

function UI({ children }: { children: React.ReactNode }) {
  return <span className="text-text-1">{children}</span>;
}

function TextLink({ href, children }: { href: string; children: React.ReactNode }) {
  return (
    <Link href={href} className="text-text-1 underline underline-offset-4">
      {children}
    </Link>
  );
}

const count = (n: number) => n.toLocaleString("en-US");

export default function AgentsPage() {
  return (
    <div className="flex min-h-dvh flex-col bg-page text-text-1">
      <header className="border-b border-line">
        <div className="mx-auto flex w-full max-w-measure items-center px-inset py-1">
          <Link href="/" className="inline-flex h-(--control) items-center type-label text-text-1 underline-offset-4 hover:underline">
            Monotes
          </Link>
        </div>
      </header>
      <main className="mx-auto flex w-full max-w-measure flex-1 flex-col gap-10 px-inset py-10">
        <header className="flex flex-col gap-3">
          <h1 className="type-title text-text-1">Work on a note with your coding agent</h1>
          <p className="type-body text-text-2">
            You can let a coding agent you already use read or edit the notes you choose while you keep typing. Monotes
            doesn&rsquo;t run your agent, sign in to it or send it messages. You keep giving it instructions in its own
            window, and it reaches Monotes with its own key.
          </p>
          <p className="type-caption text-text-2">
            Monotes is a free beta. The limits on this page may change while it is in beta.
          </p>
        </header>

        <Section id="which-agents" title="Which agents can connect">
          <p>
            Coding agents that follow written instructions and make web requests from a terminal can connect, such as
            Claude Code, Codex (desktop or CLI) and Cursor. Ordinary chat apps can&rsquo;t, because they can&rsquo;t send
            those requests or save a file on your computer.
          </p>
        </Section>

        <Section id="connect" title="Connect an agent with one message">
          <List ordered>
            <li>
              Sign in, open the note, and choose <UI>Agent access</UI> in the note&rsquo;s status bar.
            </li>
            <li>
              Choose <UI>Allow agents on this note</UI>. Monotes stores the note in your cloud account and switches it to
              live editing, so it becomes a connected note.
            </li>
            <li>
              Pick your agent and whether it <UI>Can read</UI> or <UI>Can edit</UI> this note, then choose{" "}
              <UI>Create setup message</UI>.
            </li>
            <li>Copy the message and paste it into your agent.</li>
          </List>
          <p>
            The message holds a setup code. The code works once, and only for 10 minutes. Your agent uses it to save
            its access file and then reads the note. Monotes shows <UI>Code accepted</UI> when the agent has used the
            code, and <UI>connected</UI> once the agent has read the note. Your agent may ask your permission to contact
            Monotes or to save the file. You don&rsquo;t install anything or set environment variables.
          </p>
          <p>
            If a setup stalls, choose <UI>New code</UI> or <UI>Cancel</UI>. Either one removes any connection the
            unused code made.
          </p>
        </Section>

        <Section id="access" title="You choose each note and what the agent may do">
          <p>
            An agent reaches only the notes you give it, one at a time. For each note, it either <UI>Can read</UI> or{" "}
            <UI>Can edit</UI>. An agent that can only read gets its edits refused.
          </p>
          <p>
            Connect each agent once. To let it work on another note, open that note&rsquo;s <UI>Agent access</UI> and
            give it access there. That needs no new code.
          </p>
        </Section>

        <Section id="access-file" title="What the access file holds">
          <p>
            Your agent saves one private file per connection in <code className="type-code text-text-1">~/.config/monotes/</code>
            , readable only by your user account on that computer. The file holds four values:
          </p>
          <List>
            <li>the Monotes address the key is for</li>
            <li>the agent&rsquo;s key</li>
            <li>the file&rsquo;s own name</li>
            <li>the link to the note you connected it from</li>
          </List>
          <p>
            It holds no note text and nothing about your Google account. The agent reads the address and key from the
            file without running it, and sends the key only to that address. Monotes keeps only a hash of each key and
            each setup code, so it can&rsquo;t show either one again.
          </p>
          <p>
            Anyone who can read the file can act as that agent on its notes. If the file might have leaked, remove the
            agent.
          </p>
        </Section>

        <Section id="edits" title="How agent edits meet your typing">
          <p>
            An agent edits by replacing an exact passage or adding text at the end, based on the version it last read.
            If the edit doesn&rsquo;t touch anything changed since that read, Monotes merges it with your typing. If it
            does, Monotes refuses the edit as a conflict, and the agent reads the note again and retries.
          </p>
          <p>
            Monotes can&rsquo;t check typing it hasn&rsquo;t received yet, such as text written offline. When that typing
            lands in text an agent changed, Monotes flags it and keeps your text from before the merge for comparison.
            Agents see your edits only when they read the note again.
          </p>
        </Section>

        <Section id="changes" title="See and undo what an agent changed">
          <p>
            Text an agent changes is highlighted briefly in the editor, labelled with the agent&rsquo;s name.{" "}
            <UI>Changes</UI> lists agent edits and saved versions. You can compare any version with the current note and
            restore it as a new version. Monotes saves the current text first, so restoring loses nothing.
          </p>
        </Section>

        <Section id="remove" title="Remove an agent&rsquo;s access">
          <List>
            <li>
              To take one note away, open its <UI>Agent access</UI> and choose <UI>Remove</UI> next to the agent.
            </li>
            <li>
              To disconnect an agent from every note, choose <UI>Revoke key</UI> on the{" "}
              <TextLink href="/agent-access">Agent access page</TextLink>.
            </li>
          </List>
          <p>Monotes checks access on every request, so the agent&rsquo;s next request is refused.</p>
        </Section>

        <Section id="storage" title="Connected notes are stored on our servers">
          <p>
            A connected note and its history are stored on Monotes&rsquo;s Convex backend so your agent can reach them.
            They aren&rsquo;t end-to-end encrypted. A Local only note never leaves your device, and no agent can reach
            it.
          </p>
        </Section>

        <Section id="limits" title="Limits">
          <List>
            <li>A connected note can hold up to {count(MAX_NOTE_CHARS)} characters.</li>
            <li>
              Its full edit history is kept for 30 days. Older saved versions are thinned to one a day and removed after
              a year.
            </li>
            <li>Each agent key can make {count(RATE_LIMIT_PER_WINDOW)} requests a minute.</li>
            <li>An account can have {count(MAX_CONNECTIONS_PER_USER)} connected agents.</li>
            <li>
              An account can have {count(MAX_PENDING_PAIRINGS)} setup codes waiting at once, and create{" "}
              {count(MAX_PAIRINGS_PER_HOUR)} an hour.
            </li>
          </List>
        </Section>
      </main>
    </div>
  );
}
