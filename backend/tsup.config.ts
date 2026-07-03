import { defineConfig } from "tsup";

export default defineConfig({
  entry: ["src/index.ts"],
  format: ["esm"],
  dts: false,
  sourcemap: true,
  clean: true,
  // 所有 workspace 依赖必须打入 bundle，因为运行时没有 node_modules 上下文
  noExternal: ["@knomate/shared"]
});
