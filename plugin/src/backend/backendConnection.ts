/**
 * 文件功能：生成插件连接本地后端所需的网络地址。
 * 边界说明：这里只处理地址拼装，不启动进程，也不读取 Vault。
 */

export type BackendConnectionSettings = {
  host: string;
  port: number;
};

/**
 * 根据后端设置生成 WebSocket 地址。
 * @param settings 后端主机和端口
 * @returns 插件 WebSocket 客户端可直接连接的地址
 */
export function createBackendWebSocketUrl(settings: BackendConnectionSettings): string {
  return `ws://${settings.host}:${settings.port}`;
}
