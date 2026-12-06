import type { Metadata } from "next";
import { LegalDocument, LegalList, LegalSection, TextLink } from "@/components/legal/document";
import { Fact } from "@/components/legal/facts";

export const metadata: Metadata = {
  title: "Privacy policy · Monotes",
  description:
    "What Monotes stores, where it is stored, what agents can see, and how to delete your data.",
};

export default function PrivacyPage() {
  return (
    <LegalDocument title="Privacy policy">
      <LegalSection id="summary" title="Summary">
        <p>
          This policy explains what Monotes stores, where it is stored and how to remove it. Monotes is run
          by <Fact name="operator" /> (&ldquo;we&rdquo;). It is a free beta, so this policy may change. The{" "}
          <TextLink href="#changes">Changes</TextLink> section says how we tell you.
        </p>
        <LegalList>
          <li>A Local only note&rsquo;s text stays in your browser. We never receive it.</li>
          <li>
            Synced and Connected notes are stored on our servers at Convex. They are not end-to-end
            encrypted.
          </li>
          <li>An agent can reach only the notes you grant it, each one separately.</li>
          <li>We use cookies only to keep you signed in. There is no analytics, advertising or tracking.</li>
          <li>You can delete your account and its cloud data yourself, in Settings.</li>
        </LegalList>
      </LegalSection>

      <LegalSection id="device" title="Notes on your device">
        <p>
          Monotes keeps every note on this device in your browser&rsquo;s IndexedDB storage for this site. A Local only
          note&rsquo;s text and title never leave your device. When you are signed in and open one, Monotes
          asks our server whether your account holds a note with the same id, to pick up a copy synced from
          another device. That sends the note&rsquo;s random id, which we don&rsquo;t store. Typing that hasn&rsquo;t been saved yet is held in session storage, so reloading the tab
          doesn&rsquo;t lose it. Kept text, which Monotes sets aside for you to review, also stays on the
          device.
        </p>
        <p>
          This storage belongs to this browser profile and site address. Clearing the site&rsquo;s data
          deletes it, and we can&rsquo;t restore it. Signing out hides an account&rsquo;s notes on this
          device without deleting them.
        </p>
      </LegalSection>

      <LegalSection id="cloud" title="Notes in your cloud account">
        <p>
          When you sign in and choose Sync to cloud on a note, it becomes Synced. We store its text, its id
          and when it last changed, so it can follow your account to your other devices.
        </p>
        <p>When you allow agents on a note, it becomes a Connected note. For a Connected note we also store:</p>
        <LegalList>
          <li>each change, with who made it (you, a named agent or a restore) and when</li>
          <li>
            saved versions of the full text, made when you connect the note, from time to time while you
            edit, before each agent edit and before a restore
          </li>
          <li>
            other full copies kept on the server, such as the copy you didn&rsquo;t choose when two copies
            differed
          </li>
          <li>a list of agent edits and restores</li>
          <li>an id for each browser tab that edits the note</li>
        </LegalList>
        <p>
          When you search, the words you type are sent to our servers to search your Synced and Connected
          notes. We don&rsquo;t save them.
        </p>
        <p>
          Cloud data is stored with Convex (convex.dev), our database and backend provider, in{" "}
          <Fact name="convexRegion" />. It travels over encrypted connections, but notes are not end-to-end
          encrypted, so Convex and we can technically read them. We don&rsquo;t look at your notes unless you
          ask us to help with a problem or the law requires it.
        </p>
      </LegalSection>

      <LegalSection id="agents" title="Coding agents">
        <p>
          Agent access is off until you turn it on for a note. After that:
        </p>
        <LegalList>
          <li>
            An agent can reach only the notes you grant it, and for each one it can either read or edit. You
            can remove access to one note in Agent access, or remove an agent entirely on the{" "}
            <TextLink href="/agent-access">Agent access</TextLink> page.
          </li>
          <li>
            For each agent we store the name you gave it, a hash of its key, the first characters of the key,
            when it was created and last used, which notes it can reach and the name of its access file. We
            never store the key itself. Setup codes are stored only as hashes, work once and expire after 10
            minutes.
          </li>
          <li>
            Each edit an agent sends leaves a short receipt, so a retried request isn&rsquo;t applied twice.
            Receipts older than a day are deleted the next time that agent sends an edit.
          </li>
          <li>
            The agent runs on your computer, under your account with its own provider, such as Anthropic,
            OpenAI or Cursor. When it reads a note, the text goes to that agent and its provider under their
            terms, not ours.
          </li>
        </LegalList>
      </LegalSection>

      <LegalSection id="google" title="Your Google account">
        <p>
          You sign in with Google. Google gives us your name, email address, profile picture and an id for
          your Google account. We store these to identify your account and show who is signed in, and we
          update them from Google each time you sign in. You can change the name Monotes shows in Settings,
          but signing in again replaces it with your Google name. We also store your sign-in sessions so you
          stay signed in. We never see your Google password, and we don&rsquo;t ask
          for any other Google data.
        </p>
      </LegalSection>

      <LegalSection id="cookies" title="Cookies and browser storage">
        <p>Monotes sets cookies only to sign you in:</p>
        <LegalList>
          <li>
            <code className="mono">__Host-__convexAuthJWT</code> holds your sign-in token.
          </li>
          <li>
            <code className="mono">__Host-__convexAuthRefreshToken</code> renews it.
          </li>
          <li>
            <code className="mono">__Host-__convexAuthOAuthVerifier</code> exists only while you sign in with
            Google.
          </li>
        </LegalList>
        <p>
          They last up to 30 days. We use no analytics, advertising or tracking cookies, and no third-party
          trackers. Your browser&rsquo;s local storage also keeps a copy of your sign-in token, your theme,
          your editor settings, which account the device is showing and which tips you have dismissed. That
          stays on your device.
        </p>
      </LegalSection>

      <LegalSection id="services" title="Other services">
        <LegalList>
          <li>Google handles sign-in. Your profile picture comes from Google through our website.</li>
          <li>
            When you open Appearance settings, your browser downloads theme colours from tweakcn.com, and
            from any theme address you enter. Those sites see your IP address.
          </li>
          <li>
            <Fact name="webHost" /> serves the website and may keep standard request logs, such as IP
            addresses and the pages requested.
          </li>
          <li>Convex keeps logs of server requests so we can run and fix the service.</li>
        </LegalList>
        <p>
          We don&rsquo;t sell your data or share it for advertising. We share it only with the providers
          above, to run Monotes, or when the law requires it.
        </p>
      </LegalSection>

      <LegalSection id="retention" title="How long we keep data">
        <LegalList>
          <li>Data on your device stays until you delete it or clear the site&rsquo;s data.</li>
          <li>A Synced note stays while it is in your account.</li>
          <li>
            A Connected note keeps its full change history and saved versions for 30 days. After that, older
            changes are removed, and older saved versions are thinned to one a day and removed after a year.
          </li>
          <li>
            Deleting a Synced or Connected note moves it to Trash for 30 days. After that we erase its text,
            history and saved versions, and keep only a record, with no text, that the note was deleted.
          </li>
          <li>Records of agent edit requests are removed after a day.</li>
          <li>
            Removing an agent ends its access at once, but we keep its record (its name, key hash and dates)
            and the records of its setup codes. They are deleted with your account.
          </li>
          <li>Your account details stay until you delete your account.</li>
        </LegalList>
      </LegalSection>

      <LegalSection id="your-data" title="Get a copy or delete your data">
        <p>
          Your notes are plain text you can copy out of the editor at any time. For a copy of everything we
          store about your account, email <Fact name="contactEmail" />.
        </p>
        <p>
          To delete your account, open Settings, then Account, then Delete my account. Within minutes we
          delete your account details, your Synced and Connected notes (including those in Trash) with their
          history and saved versions, and your agents with their access and setup codes. You choose whether
          this device removes its copies of your notes or keeps them. To remove notes from your other
          devices, clear the site&rsquo;s data in each browser.
        </p>
      </LegalSection>

      <LegalSection id="children" title="Children">
        <p>
          Monotes is not meant for anyone under <Fact name="minimumAge" />.
        </p>
      </LegalSection>

      <LegalSection id="changes" title="Changes">
        <p>
          When what we store or how we use it changes, we&rsquo;ll update this page and its effective date.
          Before a change that gives you less privacy takes effect, we&rsquo;ll tell signed-in users.
        </p>
      </LegalSection>

      <LegalSection id="contact" title="Contact">
        <p>
          Send questions and requests to <Fact name="contactEmail" />. See also the{" "}
          <TextLink href="/terms">terms of service</TextLink>.
        </p>
      </LegalSection>
    </LegalDocument>
  );
}
