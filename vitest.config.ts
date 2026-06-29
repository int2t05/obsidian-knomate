import { defineConfig } from "vitest/config";

export default defineConfig({
  test: {
    include: ["shared/test/**/*.test.ts", "backend/test/**/*.test.ts", "plugin/test/**/*.test.ts"],
    environment: "node",
    globals: false
  },
  resolve: {
    alias: {
      "@knomate/shared": new URL("./shared/src/index.ts", import.meta.url).pathname,
      "@knomate/backend": new URL("./backend/src/index.ts", import.meta.url).pathname,
      "@knomate/plugin": new URL("./plugin/src/main.ts", import.meta.url).pathname
    }
  }
});
