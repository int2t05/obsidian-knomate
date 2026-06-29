import { defineConfig } from "vitest/config";

export default defineConfig({
  test: {
    include: ["test/**/*.test.ts"],
    environment: "node",
    globals: false
  },
  resolve: {
    alias: {
      "@knomate/shared": new URL("../shared/src/index.ts", import.meta.url).pathname
    }
  }
});
