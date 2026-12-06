import { ImageResponse } from "next/og";
import { commitMono } from "@/lib/site";
import { SiteMark } from "@/lib/site-mark";

export const size = { width: 180, height: 180 };
export const contentType = "image/png";

export default async function AppleIcon() {
  return new ImageResponse(<SiteMark size={size.width} />, {
    ...size,
    fonts: [{ name: "Commit Mono", data: await commitMono(), weight: 400, style: "normal" }],
  });
}
