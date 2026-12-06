/* Facts only the owner can supply. A null value renders as a marked placeholder, so
   an unfilled fact is visible on the page instead of silently wrong. */
const FACTS = {
  operator: { label: "operator legal name", value: null },
  contactEmail: { label: "contact email", value: null },
  effectiveDate: { label: "effective date", value: null },
  convexRegion: { label: "Convex deployment region", value: null },
  webHost: { label: "web host", value: null },
  minimumAge: { label: "minimum age", value: null },
  governingLaw: { label: "governing law and courts", value: null },
} satisfies Record<string, { label: string; value: string | null }>;

type FactName = keyof typeof FACTS;

export function Fact({ name }: { name: FactName }) {
  const { label, value } = FACTS[name] as { label: string; value: string | null };
  if (value === null) {
    return <span className="bg-warn-tint text-warn-text">[{label}]</span>;
  }
  if (name === "contactEmail") {
    return (
      <a href={`mailto:${value}`} className="text-text-1 underline underline-offset-4">
        {value}
      </a>
    );
  }
  return value;
}
