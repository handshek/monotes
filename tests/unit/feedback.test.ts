import { describe, expect, it } from "vitest";
import { feedbackMailto } from "../../src/lib/feedback";
import { CONTACT_EMAIL } from "../../src/config/site";

const context = {
  version: "0.1.0",
  build: "abc1234",
  userAgent: "Mozilla/5.0 (Macintosh) Safari/605.1.15",
};

function parse(link: string) {
  const [address, query] = link.slice("mailto:".length).split("?");
  const params = new URLSearchParams(query.replace(/\+/g, "%2B"));
  return { address, subject: params.get("subject"), body: params.get("body") ?? "" };
}

describe("feedbackMailto", () => {
  it("addresses the configured contact", () => {
    expect(parse(feedbackMailto(context)).address).toBe(CONTACT_EMAIL);
    expect(parse(feedbackMailto(context, "team@example.com")).address).toBe("team@example.com");
  });

  it("prefills a subject, the app version, build and browser", () => {
    const { subject, body } = parse(feedbackMailto(context));
    expect(subject).toBe("Monotes feedback");
    expect(body).toContain("Monotes 0.1.0 (build abc1234)");
    expect(body).toContain("Browser: Mozilla/5.0 (Macintosh) Safari/605.1.15");
  });

  it("keeps characters that would break the link inside the body", () => {
    const { body } = parse(feedbackMailto({ ...context, userAgent: "Agent & co?x=1#y+z" }));
    expect(body).toContain("Browser: Agent & co?x=1#y+z");
  });
});
