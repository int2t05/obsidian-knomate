import esbuild from "esbuild";
import { cp, mkdir, writeFile } from "node:fs/promises";
import { existsSync } from "node:fs";

await esbuild.build({
  entryPoints: ["src/main.ts"],
  bundle: true,
  format: "cjs",
  target: "es2023",
  platform: "browser",
  outfile: "main.js",
  external: ["obsidian", "electron", "@codemirror/*", "@lezer/*", "child_process"],
  sourcemap: true
});

// 将后端构建产物复制到插件目录
const backendSrc = "../backend/dist";
const backendDest = "backend";
if (existsSync(backendSrc)) {
  await cp(backendSrc, backendDest, { recursive: true });
  console.log("[knomate] backend dist copied to plugin/backend/");
} else {
  console.warn("[knomate] backend/dist not found, skipping copy — build backend first");
}

// 在后端目录写入 package.json，消除 ESM 重解析警告
await writeFile("backend/package.json", JSON.stringify({ type: "module" }), "utf-8");
console.log("[knomate] backend/package.json written");

// 将 ws 依赖复制到插件 node_modules，使 spawn 后的 Node 进程能解析
const wsSrc = "../node_modules/ws";
const wsDest = "node_modules/ws";
if (existsSync(wsSrc)) {
  await mkdir("node_modules", { recursive: true });
  await cp(wsSrc, wsDest, { recursive: true });
  console.log("[knomate] ws copied to plugin/node_modules/ws");
} else {
  console.warn("[knomate] ws not found in root node_modules, skipping copy");
}
