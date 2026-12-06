import { SODIUM } from "@/lib/site";

/* The Monotes mark: a monospace "m" in ink on a square of sodium yellow, edged in gold so it holds on white. */
export function SiteMark({ size }: { size: number }) {
  const edge = Math.max(1, Math.round(size / 32));
  return (
    <div
      style={{
        width: size,
        height: size,
        display: "flex",
        alignItems: "center",
        justifyContent: "center",
        background: SODIUM.light.slab,
        border: `${edge}px solid ${SODIUM.light.slabEdge}`,
        color: SODIUM.light.text1,
        fontFamily: "Commit Mono",
        fontSize: Math.round(size * 0.78),
        lineHeight: 1,
        paddingBottom: Math.round(size * 0.1),
      }}
    >
      m
    </div>
  );
}