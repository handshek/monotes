import nextVitals from "eslint-config-next/core-web-vitals";
import nextTypescript from "eslint-config-next/typescript";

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
    // React Compiler rules new in eslint-config-next 16. They flag existing effects and refs; warn until those are reworked.
    rules: {
      "react-hooks/set-state-in-effect": "warn",
      "react-hooks/refs": "warn",
    },
  },
];

export default eslintConfig;
