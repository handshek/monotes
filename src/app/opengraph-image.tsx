import { ImageResponse } from "next/og";
import { SITE_DESCRIPTION, SITE_NAME, SITE_PROMISE, SODIUM, commitMono } from "@/lib/site";
import { SiteMark } from "@/lib/site-mark";

export const alt = `${SITE_NAME}: ${SITE_PROMISE}`;
export const size = { width: 1200, height: 630 };
export const contentType = "image/png";

const { page, text1, text2, line } = SODIUM.light;

/* A Sodium page in miniature: white ground, 1px rules for structure, one slab, everything in Commit Mono. */
export default async function OpenGraphImage() {
  return new ImageResponse(
    (
      <div style={{ width: "100%", height: "100%", display: "flex", flexDirection: "column", background: page, color: text1, fontFamily: "Commit Mono", padding: 40 }}>
        <div style={{ flex: 1, display: "flex", flexDirection: "column", border: `1px solid ${line}` }}>
          <div style={{ display: "flex", alignItems: "center", gap: 16, padding: "20px 32px", borderBottom: `1px solid ${line}`, fontSize: 26 }}>
            <SiteMark size={40} />
            {SITE_NAME}
          </div>
          <div style={{ flex: 1, display: "flex", flexDirection: "column", justifyContent: "center", gap: 28, padding: "0 32px" }}>
            <div style={{ fontSize: 62, lineHeight: 1.1, letterSpacing: -1.5 }}>{SITE_PROMISE}</div>
            <div style={{ fontSize: 24, lineHeight: 1.45, color: text2, maxWidth: 980 }}>{SITE_DESCRIPTION}</div>
          </div>
        </div>
      </div>
    ),
    { ...size, fonts: [{ name: "Commit Mono", data: await commitMono(), weight: 400, style: "normal" }] },
  );
}