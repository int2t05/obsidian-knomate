/**
 * 文件功能：定义 KnoMate 跨包共享的结构化错误。
 * 边界说明：错误码必须可被插件、后端和测试稳定引用，不能写入敏感信息。
 */

export type KnoMateErrorCode =
  | "INVALID_EVENT"
  | "INVALID_JSON"
  | "INVALID_TOOL_ARGUMENTS"
  | "UNKNOWN_TOOL"
  | "MODEL_CONFIG_MISSING"
  | "MODEL_REQUEST_FAILED"
  | "MODEL_TIMEOUT"
  | "EMBEDDING_REQUEST_FAILED"
  | "WEBSOCKET_DISCONNECTED"
  | "WRITE_REJECTED"
  | "WRITE_PREVIEW_REQUIRED"
  | "WRITE_FAILED"
  | "TOOL_LOOP_LIMIT_EXCEEDED"
  | "WEB_SEARCH_DISABLED"
  | "WEB_SEARCH_REQUEST_FAILED"
  | "PLUGIN_TOOL_TIMEOUT"
  | "INDEX_NOT_READY"
  | "NOTE_NOT_FOUND"
  | "NO_ACTIVE_NOTE"
  | "VAULT_WRITE_FAILED";

export type KnoMateError = {
  code: KnoMateErrorCode;
  message: string;
  details?: unknown;
};

/**
 * 创建跨包传递的结构化错误对象。
 * @param code 稳定错误码
 * @param message 面向开发者和用户的功能性错误说明
 * @param details 可选调试信息，不允许包含密钥
 * @returns 结构化错误对象
 */
export function createKnoMateError(code: KnoMateErrorCode, message: string, details?: unknown): KnoMateError {
  return details === undefined ? { code, message } : { code, message, details };
}
