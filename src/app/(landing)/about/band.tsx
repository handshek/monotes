import type { ComponentProps, ReactNode } from "react";
import { cn } from "@/lib/sodium/utils";

/*
 * The landing page is one ruled sheet. Every band draws a rule across the
 * whole window, and its content column carries the two rails, so the rails run
 * unbroken from the header to the footer and each rule meets them at a plus.
 * These lines are solid and faint; dashed lines are kept for dividers inside a band.
 */
type BandProps = Omit<ComponentProps<"section">, "children"> & {
  /** Two digits printed in the left margin on wide screens, beside the junction. */
  index?: string;
  /** Classes for the inner column, the part between the rails. */
  inner?: string;
  children: ReactNode;
};

export function Band({ index, inner, className, children, ...props }: BandProps) {
  return (
    <section className={cn("border-t border-line-faint px-3 md:px-6", className)} {...props}>
      <Column className={inner}>
        <Junction />
        {index && (
          <span aria-hidden="true" className="absolute top-0 right-full hidden -translate-y-1/2 pe-3 type-micro whitespace-nowrap text-text-3 xl:block">
            {index} ──
          </span>
        )}
        {children}
      </Column>
    </section>
  );
}

/* The column between the rails. Header and footer use it without a section. */
export function Column({ className, children }: { className?: string; children: ReactNode }) {
  return <div className={cn("relative mx-auto w-full max-w-280 border-x border-line-faint", className)}>{children}</div>;
}

/* The plus where a band's rule crosses the two rails, at the column's top edge or its bottom one. */
export function Junction({ edge = "top" }: { edge?: "top" | "bottom" }) {
  const plus = cn(
    "absolute flex size-3 items-center justify-center bg-page type-code text-text-3",
    edge === "top" ? "top-0 -translate-y-1/2" : "bottom-0 translate-y-1/2",
  );
  return (
    <>
      <span aria-hidden="true" className={cn(plus, "left-0 -translate-x-1/2")}>
        +
      </span>
      <span aria-hidden="true" className={cn(plus, "right-0 translate-x-1/2")}>
        +
      </span>
    </>
  );
}
