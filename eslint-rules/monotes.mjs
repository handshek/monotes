// Monotes' own lint rules, for mistakes agents made more than once. Each message names the fix.
import { readFileSync } from "node:fs";

/**
 * The terms CONTEXT.md lists under _Avoid_, mapped to the term to use. Single words such as "user" or "archive" are
 * left out: they are ordinary English in copy and code. Read once, so CONTEXT.md stays the only list.
 */
export function avoidedTerms(contextMd) {
  const terms = [];
  let current = null;
  for (const line of contextMd.split("\n")) {
    const term = line.match(/^\*\*(.+?)\*\*:\s*$/);
    if (term) current = term[1];
    const avoid = line.match(/^_Avoid_:\s*(.+)$/);
    if (avoid && current) {
      for (const phrase of avoid[1].split(",").map((p) => p.trim())) {
        if (phrase.includes(" ")) terms.push({ phrase, use: current });
      }
    }
  }
  if (terms.length === 0) {
    throw new Error("monotes/context-terms found no _Avoid_ terms in CONTEXT.md. Keep its **Term**: / _Avoid_: lines.");
  }
  return terms;
}

const escape = (text) => text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

const contextTerms = {
  meta: {
    type: "problem",
    docs: { description: "Use CONTEXT.md's terms in strings people read" },
    schema: [],
  },
  create(context) {
    const contextMd = readFileSync(new URL("../CONTEXT.md", import.meta.url), "utf8");
    const patterns = avoidedTerms(contextMd).map(({ phrase, use }) => ({
      phrase,
      use,
      // Whole words, any case, with or without a plural s. Hyphenated keys such as "local-notes" are code, not copy.
      regex: new RegExp(`\\b${escape(phrase).replace(/ /g, "\\s+")}s?\\b`, "i"),
    }));
    function check(node, text) {
      for (const { phrase, use, regex } of patterns) {
        if (regex.test(text)) {
          context.report({
            node,
            message: `"${phrase}" is a term CONTEXT.md avoids. Say "${use}" instead (see CONTEXT.md).`,
          });
          return;
        }
      }
    }
    return {
      Literal(node) {
        if (typeof node.value !== "string") return;
        const parent = node.parent;
        if (parent?.type === "ImportDeclaration" || parent?.type === "ExportNamedDeclaration") return;
        check(node, node.value);
      },
      TemplateElement(node) {
        check(node, node.value.cooked ?? node.value.raw);
      },
      JSXText(node) {
        check(node, node.value);
      },
    };
  },
};

/** The `title` of a page's `metadata` export, or of the object its `generateMetadata` returns. */
function isPageTitle(property) {
  if (property.key?.type !== "Identifier" || property.key.name !== "title") return false;
  const object = property.parent;
  if (object?.type !== "ObjectExpression") return false;
  const holder = object.parent;
  if (holder?.type === "VariableDeclarator" && holder.id.type === "Identifier" && holder.id.name === "metadata") {
    return true;
  }
  if (holder?.type === "ReturnStatement") {
    let fn = holder.parent;
    while (fn && !/Function/.test(fn.type)) fn = fn.parent;
    return fn?.type === "FunctionDeclaration" && fn.id?.name === "generateMetadata";
  }
  return false;
}

const noSiteNameInTitle = {
  meta: {
    type: "problem",
    docs: { description: "Let the root layout's title template add the site name" },
    schema: [],
  },
  create(context) {
    function report(node) {
      context.report({
        node,
        message:
          'The title template in src/app/layout.tsx already adds " · Monotes". Give only this page\'s name, as in title: "Privacy policy".',
      });
    }
    return {
      Property(node) {
        if (!isPageTitle(node)) return;
        const value = node.value;
        if (value.type === "Literal" && typeof value.value === "string" && /monotes/i.test(value.value)) report(value);
        if (value.type === "TemplateLiteral") {
          const names = value.expressions.some((e) => e.type === "Identifier" && e.name === "SITE_NAME");
          if (names || value.quasis.some((q) => /monotes/i.test(q.value.raw))) report(value);
        }
      },
    };
  },
};

const plugin = {
  meta: { name: "monotes" },
  rules: { "context-terms": contextTerms, "no-site-name-in-title": noSiteNameInTitle },
};

export default plugin;
