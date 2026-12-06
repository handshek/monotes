import { fileURLToPath } from "node:url";
import { defineConfig } from "vitest/config";

export default defineConfig({
  resolve: {
    alias: { "@": fileURLToPath(new URL("./src", import.meta.url)) },
  },
  test: {
    include: ["tests/unit/**/*.test.ts"],
    environment: "edge-runtime",
    setupFiles: ["tests/unit/scheduled-functions-guard.ts"],
    server: { deps: { inline: ["convex-test"] } },
  },
});
