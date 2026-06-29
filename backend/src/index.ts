/**
 * 文件功能：KnoMate 本地后端入口。
 * 边界说明：后端启动 WebSocket 服务，不直接扫描或读写 Vault。
 */

import { defaultBackendConfig } from "./config/backendConfig";
import { startKnoMateWebSocketServer } from "./server/websocketServer";

export { startKnoMateWebSocketServer } from "./server/websocketServer";
export type { KnoMateWebSocketServer } from "./server/websocketServer";

/**
 * 按默认配置启动后端服务。
 * @returns WebSocket 服务句柄
 */
export function startDefaultBackend() {
  return startKnoMateWebSocketServer(defaultBackendConfig);
}

if (import.meta.url === `file://${process.argv[1]}`) {
  startDefaultBackend().catch((error) => {
    console.error(error);
    process.exitCode = 1;
  });
}
