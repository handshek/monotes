import nextVitals from "eslint-config-next/core-web-vitals";
import nextTypescript from "eslint-config-next/typescript";
import monotes from "./eslint-rules/monotes.mjs";

const eslintConfig = [
  {
    ignores: [
      "convex/_generated/**",
      // Sodium's registry code, replaced on update; checked by sodium.eslint.config.mjs instead.
      "src/components/sodium/**",
      "src/lib/sodium/**",
    ],
  },
  ...nextVitals,
  ...nextTypescript,
  {
    // React Compiler rules new in eslint-config-next 16. Read browser state with useSyncExternalStore (see
    // src/hooks/use-stored-string.ts), derive what a render can compute, and update refs in an effect.
    rules: {
      "react-hooks/set-state-in-effect": "error",
      "react-hooks/refs": "error",
    },
  },
  {
    files: ["src/**/*.{ts,tsx}", "convex/**/*.ts"],
    plugins: { monotes },
    rules: { "monotes/context-terms": "error" },
  },
  {
    // Every type role is Commit Mono (AGENTS.md); tests/unit/fonts.test.ts guards the CSS side.
    files: ["src/**/*.{ts,tsx}"],
    rules: {
      "no-restricted-imports": [
        "error",
        {
          patterns: [
            {
              group: ["next/font", "next/font/*"],
              message: "Monotes sets every type role in Commit Mono, loaded by src/components/sodium/tokens.css. Use a type-* class.",
            },
          ],
        },
      ],
      "no-restricted-syntax": [
        "error",
        {
          selector: "Property[key.name='fontFamily'] > Literal[value!=/^(Commit Mono|inherit|var\\(--font-(mono|sans)\\))( !important)?$/]",
          message: 'Set fontFamily to "var(--font-mono)", or "Commit Mono" where CSS variables don\'t reach (next/og images).',
        },
      ],
    },
  },
  {
    files: ["src/app/**/*.{ts,tsx}"],
    ignores: ["src/app/layout.tsx"],
    plugins: { monotes },
    rules: { "monotes/no-site-name-in-title": "error" },
  },
];

export default eslintConfig;
