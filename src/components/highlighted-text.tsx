import type { TextMatch } from "@/lib/note-summary";

/** Text with its search match marked. */
export function HighlightedText({ before, match, after }: TextMatch) {
  return (
    <>
      {before}
      <mark className="selected">{match}</mark>
      {after}
    </>
  );
}
