"use client";

import ReactMarkdown, { type Components } from "react-markdown";
import remarkGfm from "remark-gfm";
import { safeHref } from "@/lib/editor-links";
import { Checkbox } from "@/components/sodium/ui/checkbox";
import { cn } from "@/lib/sodium/utils";

/*
 * Renders a note's Markdown as React elements, never as an HTML string. Raw HTML in the note is dropped
 * (skipHtml), links keep only http(s) and mailto targets, and images aren't loaded: a remote image would
 * tell its server that the note was opened, and the Content-Security-Policy allows images from this site only.
 */

const heading = "mt-6 mb-2 text-text-1 first:mt-0";
const linkClass = "text-accent-text underline underline-offset-4";
// rel and target come last, so nothing from the note can override them.
const external = { target: "_blank", rel: "noopener noreferrer" } as const;

/* react-markdown hands each renderer its syntax-tree node, which mustn't reach the DOM as an attribute. */
function omitNode<P extends { node?: unknown }>(props: P): Omit<P, "node"> {
  const rest = { ...props };
  delete rest.node;
  return rest;
}

const components: Components = {
  // Sodium sets every word at 400, so heading levels step down by type role: sizes first, then the label roles.
  h1: (props) => <h1 className={cn(heading, "type-title")} {...omitNode(props)} />,
  h2: (props) => <h2 className={cn(heading, "type-heading")} {...omitNode(props)} />,
  h3: (props) => <h3 className={cn(heading, "type-heading-sm")} {...omitNode(props)} />,
  h4: (props) => <h4 className={cn(heading, "type-label-lg")} {...omitNode(props)} />,
  h5: (props) => <h5 className={cn(heading, "type-label")} {...omitNode(props)} />,
  h6: (props) => <h6 className={cn(heading, "type-label-sm text-text-2")} {...omitNode(props)} />,
  p: (props) => <p className="my-3" {...omitNode(props)} />,
  a: ({ href, ...props }) => {
    const target = href ? safeHref(href) : null;
    if (!target) return <span {...omitNode(props)} />;
    return (
      <a {...omitNode(props)} href={target} className={linkClass} {...external} />
    );
  },
  img: ({ alt, src }) => {
    const target = typeof src === "string" ? safeHref(src) : null;
    const label = `Image: ${alt || "untitled"}`;
    return target ? (
      <a href={target} className={linkClass} {...external}>
        {label}
      </a>
    ) : (
      <span className="text-text-2">{label}</span>
    );
  },
  ul: ({ className, ...props }) => (
    <ul className={cn("my-3 ps-6", className?.includes("contains-task-list") ? "list-none ps-1" : "list-disc")} {...omitNode(props)} />
  ),
  ol: (props) => <ol className="my-3 list-decimal ps-6" {...omitNode(props)} />,
  li: ({ className, ...props }) => (
    <li className={cn("my-1", className?.includes("task-list-item") && "flex items-baseline gap-2")} {...omitNode(props)} />
  ),
  input: ({ type, checked }) =>
    type === "checkbox" ? (
      <Checkbox checked={Boolean(checked)} readOnly aria-label={checked ? "Done" : "To do"} className="translate-y-0.5" />
    ) : null,
  blockquote: (props) => (
    <blockquote className="my-3 bg-well px-4 py-3 text-text-2 [&>:first-child]:mt-0 [&>:last-child]:mb-0" {...omitNode(props)} />
  ),
  hr: () => <hr className="my-6 border-line" />,
  pre: (props) => (
    <pre className="my-3 overflow-x-auto bg-(--code-surface) p-3 type-code [&_code]:bg-transparent [&_code]:p-0" {...omitNode(props)} />
  ),
  // Spread first: the language class react-markdown adds has no styles here.
  code: (props) => <code {...omitNode(props)} className="bg-(--code-surface) px-1" />,
  table: (props) => (
    <div className="my-3 overflow-x-auto">
      <table className="w-full border-collapse type-body-sm" {...omitNode(props)} />
    </div>
  ),
  th: (props) => <th className="border border-line px-3 py-1.5 text-start" {...omitNode(props)} />,
  td: (props) => <td className="border border-line px-3 py-1.5" {...omitNode(props)} />,
};

const remarkPlugins = [remarkGfm];
// Unsafe targets become "", which the link and image renderers treat as no link at all.
const urlTransform = (url: string) => safeHref(url) ?? "";

/* The preview takes focus when it opens, since the editor that had it is hidden. */
const focusOnMount = (element: HTMLElement | null) => element?.focus({ preventScroll: true });

export default function MarkdownPreview({ text }: { text: string }) {
  return (
    <article ref={focusOnMount} tabIndex={-1} aria-label="Note preview" className="min-w-0 px-2 type-body text-text-1 [overflow-wrap:anywhere]">
      {text.trim() ? (
        <ReactMarkdown remarkPlugins={remarkPlugins} skipHtml urlTransform={urlTransform} components={components}>
          {text}
        </ReactMarkdown>
      ) : (
        <p className="text-text-2">Nothing to preview yet.</p>
      )}
    </article>
  );
}
