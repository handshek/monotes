"use client";

/*
 * The full title of a note whose row cuts it off, shown beside the row on hover and on keyboard focus.
 *
 * A list shares one tooltip: each row carries only a trigger, and the title is measured when a row is about to show
 * it, never while the list renders. So a list of hundreds of notes costs no layout reads and no observers, and a row
 * whose title fits shows nothing.
 *
 * The row's link already holds the whole title as text, so a screen reader reads it from there; the tooltip adds no
 * name or description to the link.
 */
import { useRef, type ComponentProps, type ReactNode } from "react";
import { Tooltip as TooltipPrimitive } from "@base-ui/react/tooltip";
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from "@/components/sodium/ui/tooltip";
import { coarsePointer } from "@/lib/sodium/portal";

export type TitleTooltipHandle = TooltipPrimitive.Handle<unknown>;

/** One per list, made outside any component, and given to the list's TitleTooltips and to each row's trigger. */
export const createTitleTooltip = (): TitleTooltipHandle => TooltipPrimitive.createHandle<unknown>();

const TITLE = '[data-slot="note-title"]';
const TRIGGER = "[data-title-tooltip]";
/** Sodium's distance between a tooltip and what it names. */
const GAP = 6;

/**
 * Whether the row draws less than its whole title. The title either truncates itself, or sits first in a link that
 * truncates the line: there, the title is cut once it reaches the room the ellipsis takes at the link's end.
 */
export function titleIsCut(trigger: Element): boolean {
  const title = trigger.querySelector<HTMLElement>(TITLE);
  if (!title) return false;
  if (title.scrollWidth > title.clientWidth) return true;
  if (trigger.scrollWidth <= trigger.clientWidth) return false;
  const ellipsis = parseFloat(getComputedStyle(trigger).fontSize);
  return title.getBoundingClientRect().right > trigger.getBoundingClientRect().right - ellipsis;
}

/**
 * Shows the title of the row the arrow keys chose, for a list that keeps focus in its search field. Closes the
 * tooltip when that row's title fits or there is no row.
 */
export function showTitleOf(handle: TitleTooltipHandle, row: Element | null) {
  const trigger = row?.querySelector(TRIGGER);
  if (trigger?.id && titleIsCut(trigger)) handle.open(trigger.id);
  else if (handle.isOpen) handle.close();
}

interface TitleTooltipsProps {
  handle: TitleTooltipHandle;
  /** The element the tooltip sits beside, found from the row's link: the row, or the panel that holds the list. */
  beside: string;
  align?: ComponentProps<typeof TooltipContent>["align"];
  children: ReactNode;
}

/** Wraps a list of rows. After one title has shown, the next row's shows at once, as in any Sodium tooltip group. */
export function TitleTooltips({ handle, beside, align, children }: TitleTooltipsProps) {
  // How far the edge to sit beside is from the link's own, measured as the tooltip opens.
  const reach = useRef(0);
  return (
    <TooltipProvider>
      {children}
      <Tooltip
        handle={handle}
        // Nothing in it to reach for, so it never holds itself open under the pointer.
        disableHoverablePopup
        onOpenChange={(open, details) => {
          if (!open) return;
          const trigger = details.trigger;
          // A finger has no hover, and a tap would leave the title sitting over the note.
          if (!trigger || coarsePointer() || !titleIsCut(trigger)) {
            details.cancel();
            // The pointer went from a row showing its title to one that needs none: the first row's goes too.
            queueMicrotask(() => {
              if (handle.isOpen) handle.close();
            });
            return;
          }
          const edge = (trigger.closest(beside) ?? trigger).getBoundingClientRect().right;
          reach.current = Math.max(0, edge - trigger.getBoundingClientRect().right);
        }}
      >
        {({ payload }) => (
          <TooltipContent
            side="right"
            align={align}
            sideOffset={() => reach.current + GAP}
            // A title is the person's own text, so it is set as written, not in a label's capitals.
            className="type-code-sm"
          >
            {typeof payload === "string" ? payload : null}
          </TooltipContent>
        )}
      </Tooltip>
    </TooltipProvider>
  );
}

/**
 * A row's link. It shows `title` when the row cuts it off. A link whose styles hang on its own data-slot passes that
 * slot again here, since the trigger would otherwise put its own in its place.
 */
export function TitleTooltipTrigger({
  handle,
  title,
  ...props
}: Omit<ComponentProps<typeof TooltipTrigger>, "handle" | "payload" | "title"> & {
  handle: TitleTooltipHandle;
  title: string | null | undefined;
}) {
  return <TooltipTrigger handle={handle} payload={title} disabled={!title} data-title-tooltip="" {...props} />;
}
