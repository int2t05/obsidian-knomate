/**
 * 文件功能：管理本地 Agent 后端启动配置。
 * 边界说明：这里只读取运行参数，不接触 Obsidian Vault。
 */

import {
  DEFAULT_BACKEND_HOST,
  DEFAULT_BACKEND_PORT,
  DEFAULT_MODEL_TIMEOUT_MS,
  DEFAULT_TOOL_TIMEOUT_MS,
  DEFAULT_MAX_TOOL_LOOPS
} from "@knomate/shared";

export type BackendConfig = {
  host: string;
  port: number;
  modelTimeoutMs: number;
  toolTimeoutMs: number;
  maxToolLoops: number;
};

export const defaultBackendConfig: BackendConfig = {
  host: DEFAULT_BACKEND_HOST,
  port: Number(process.env.KNOMATE_BACKEND_PORT ?? DEFAULT_BACKEND_PORT),
  modelTimeoutMs: DEFAULT_MODEL_TIMEOUT_MS,
  toolTimeoutMs: DEFAULT_TOOL_TIMEOUT_MS,
  maxToolLoops: DEFAULT_MAX_TOOL_LOOPS
};
