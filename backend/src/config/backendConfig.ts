/**
 * 文件功能：管理本地 Agent 后端启动配置。
 * 边界说明：这里只读取运行参数，不接触 Obsidian Vault。
 */

export type BackendConfig = {
  host: string;
  port: number;
  modelTimeoutMs: number;
  toolTimeoutMs: number;
  maxToolLoops: number;
};

export const defaultBackendConfig: BackendConfig = {
  host: "127.0.0.1",
  port: Number(process.env.KNOMATE_BACKEND_PORT ?? 48765),
  modelTimeoutMs: 120_000,
  toolTimeoutMs: 30_000,
  maxToolLoops: 8
};
