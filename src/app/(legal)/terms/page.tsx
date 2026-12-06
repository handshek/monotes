import type { Metadata } from "next";
import { LegalDocument, LegalList, LegalSection, TextLink } from "@/components/legal/document";
import { Fact } from "@/components/legal/facts";

export const metadata: Metadata = {
  title: "Terms of service · Monotes",
  description: "The terms for using the Monotes free beta, its limits, and your responsibilities for connected agents.",
};

export default function TermsPage() {
  return (
    <LegalDocument title="Terms of service">
      <LegalSection id="agreement" title="These terms">
        <p>
          These terms cover your use of Monotes, which is run by <Fact name="operator" /> (&ldquo;we&rdquo;).
          By using Monotes you agree to them. If you don&rsquo;t agree, don&rsquo;t use Monotes. The{" "}
          <TextLink href="/privacy">privacy policy</TextLink> explains what we store and how to delete it.
        </p>
      </LegalSection>

      <LegalSection id="beta" title="Free beta">
        <p>
          Monotes is free while it is in beta. It is still changing. Features may change, break or be removed,
          and data can be lost. Keep your own copy of anything important. If we add paid plans later, we
          won&rsquo;t charge you unless you choose one.
        </p>
        <p>These limits apply today:</p>
        <LegalList>
          <li>A Synced or Connected note can hold up to 200,000 characters.</li>
          <li>An account can store up to 1,000 notes and 10 million characters of note text in the cloud.</li>
          <li>A Connected note&rsquo;s full change history is kept for 30 days.</li>
          <li>An account can connect up to 20 agents.</li>
          <li>Each agent key can make up to 120 requests a minute.</li>
          <li>
            An account can have 5 setup codes waiting at once and create 30 an hour. Each code works once and
            expires after 10 minutes.
          </li>
        </LegalList>
        <p>We may change these limits or add new ones, during the beta.</p>
      </LegalSection>

      <LegalSection id="account" title="Your account">
        <p>
          You sign in with Google. You are responsible for what happens under your account, and for keeping
          your Google account and devices secure. You must be at least <Fact name="minimumAge" /> to use
          Monotes.
        </p>
      </LegalSection>

      <LegalSection id="notes" title="Your notes">
        <p>
          Your notes belong to you. You let us store, copy and process them only as needed to run Monotes for
          you, such as syncing them between your devices and sending them to agents you grant. We don&rsquo;t
          claim ownership of them, use them for advertising or use them to train AI models.
        </p>
      </LegalSection>

      <LegalSection id="agents" title="Agents you connect">
        <p>
          An agent you connect acts for you. Granting it a note lets it read that note, and edit it if you
          chose edit access. You are responsible for what your agents do with that access, and for following
          the terms of each agent&rsquo;s provider. Monotes labels each agent edit and keeps saved versions
          you can restore, but we aren&rsquo;t responsible for the changes an agent makes.
        </p>
        <p>
          Keep agent keys and access files private. Anyone who has one can use the access it carries. Remove
          access you no longer need on the <TextLink href="/agent-access">Agent access</TextLink> page.
        </p>
      </LegalSection>

      <LegalSection id="use" title="Acceptable use">
        <p>Don&rsquo;t use Monotes to:</p>
        <LegalList>
          <li>break the law or infringe anyone&rsquo;s rights</li>
          <li>reach other people&rsquo;s notes or accounts, or probe our security without permission</li>
          <li>overload the service, get around its limits, or create accounts automatically</li>
          <li>store or spread malware</li>
        </LegalList>
        <p>We may suspend or close an account that breaks these rules.</p>
      </LegalSection>

      <LegalSection id="ending" title="Ending your use">
        <p>
          You can stop using Monotes at any time. To delete your account, open Settings, then Account, then Delete my account.
          If we end the beta or shut Monotes down, we&rsquo;ll tell signed-in users in advance so they can copy
          their notes.
        </p>
      </LegalSection>

      <LegalSection id="warranty" title="No warranty">
        <p>
          Monotes is provided as is, without warranties of any kind, as far as the law allows. We don&rsquo;t
          promise that it will always be available, that it will be free of errors, or that data won&rsquo;t be
          lost.
        </p>
      </LegalSection>

      <LegalSection id="liability" title="Liability">
        <p>
          As far as the law allows, we aren&rsquo;t liable for lost data, lost profits or indirect losses that
          come from using Monotes. Nothing in these terms limits liability that the law doesn&rsquo;t let us
          limit.
        </p>
      </LegalSection>

      <LegalSection id="changes" title="Changes">
        <p>
          We&rsquo;ll post changes to these terms on this page with a new effective date. Before a significant
          change takes effect, we&rsquo;ll tell signed-in users. If you keep using Monotes after a change takes
          effect, you accept the new terms.
        </p>
      </LegalSection>

      <LegalSection id="law" title="Governing law">
        <p>
          These terms are governed by <Fact name="governingLaw" />.
        </p>
      </LegalSection>

      <LegalSection id="contact" title="Contact">
        <p>
          Send questions about these terms to <Fact name="contactEmail" />.
        </p>
      </LegalSection>
    </LegalDocument>
  );
}
