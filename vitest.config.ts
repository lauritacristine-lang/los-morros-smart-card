import { defineConfig } from "vitest/config";
import path from "node:path";
export default defineConfig({
  resolve: {
    alias: {
      "@fro/db": path.resolve(__dirname, "packages/db/src/index.ts"),
      "@fro/core": path.resolve(__dirname, "packages/core/src/index.ts"),
      "@fro/integrations": path.resolve(__dirname, "packages/integrations/src/index.ts"),
    },
  },
  test: { include: ["packages/**/*.test.ts", "tests/unit/**/*.test.ts"], testTimeout: 30000, hookTimeout: 60000 },
});
