import { ImageResponse } from "next/og";
import { commitMono } from "@/lib/site";
import { SiteMark } from "@/lib/site-mark";

export const contentType = "image/png";

const SIZES = [32, 192, 512];

export function generateImageMetadata() {
  return SIZES.map((size) => ({ id: String(size), size: { width: size, height: size }, contentType }));
}

export default async function Icon({ id }: { id: Promise<string | number> }) {
  const size = Number(await id);
  return new ImageResponse(<SiteMark size={size} />, {
    width: size,
    height: size,
    fonts: [{ name: "Commit Mono", data: await commitMono(), weight: 400, style: "normal" }],
  });
}
