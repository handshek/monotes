import Link from "next/link";
import { Fact } from "./facts";

export function LegalDocument({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <article className="flex flex-col gap-10">
      <header className="flex flex-col gap-2">
        <h1 className="type-title text-text-1">{title}</h1>
        <p className="type-caption text-text-2">
          Effective <Fact name="effectiveDate" />
        </p>
      </header>
      {children}
    </article>
  );
}

export function LegalSection({ id, title, children }: { id: string; title: string; children: React.ReactNode }) {
  return (
    <section aria-labelledby={id} className="flex flex-col gap-4 type-body text-text-2">
      <h2 id={id} className="type-heading-sm text-text-1">
        {title}
      </h2>
      {children}
    </section>
  );
}

export function LegalList({ children }: { children: React.ReactNode }) {
  return <ul className="flex list-disc flex-col gap-2 ps-6">{children}</ul>;
}

export function TextLink({ href, children }: { href: string; children: React.ReactNode }) {
  return (
    <Link href={href} className="text-text-1 underline underline-offset-4">
      {children}
    </Link>
  );
}
