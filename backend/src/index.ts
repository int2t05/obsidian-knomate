/**
 * 文件功能：KnoMate 本地后端入口。
 * 边界说明：后端启动 WebSocket 服务，不直接扫描或读写 Vault。
 */

import { fileURLToPath } from "node:url";
import { defaultBackendConfig } from "./config/backendConfig";
import { createBackendRuntime } from "./backendRuntime";
import { createProviderFromEnv } from "./providers/providerFactory";
import { startKnoMateWebSocketServer } from "./server/websocketServer";
import { createDisabledWebSearchProvider, createTavilyWebSearchProvider } from "./tools/webSearchProvider";

export { startKnoMateWebSocketServer } from "./server/websocketServer";
export type { KnoMateWebSocketServer } from "./server/websocketServer";

/**
 * 按默认配置启动后端服务。未配置模型时也启动 WS 服务，便于插件显示状态提示。
 * @returns WebSocket 服务句柄
 */
export function startDefaultBackend() {
  const provider = createProviderFromEnv(process.env);
  const webSearchProvider =
    process.env.WEB_SEARCH_ENABLED === "true" && process.env.WEB_SEARCH_PROVIDER === "tavily"
      ? createTavilyWebSearchProvider({ apiKey: process.env.WEB_SEARCH_API_KEY ?? "" })
      : createDisabledWebSearchProvider();
  return startKnoMateWebSocketServer({
    ...defaultBackendConfig,
    createRunner(pluginBridge) {
      return createBackendRuntime({
        provider,
        webSearchProvider,
        maxToolLoops: defaultBackendConfig.maxToolLoops,
        pluginBridge
      }).runner;
    }
  });
}

if (fileURLToPath(import.meta.url) === process.argv[1]) {
  startDefaultBackend().catch((error) => {
    console.error(error);
    process.exitCode = 1;
  });
}
