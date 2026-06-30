/**
 * 文件功能：跨包通用工具函数。
 * 边界说明：纯函数，无副作用，不依赖 Node.js 或 Obsidian 运行时。
 */

/**
 * 判断值是否为普通对象（非 null、非数组）。
 */
export function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

/**
 * 拼接 base URL 和路径，处理首尾斜杠。
 */
export function joinUrl(baseUrl: string, path: string): string {
  return `${baseUrl.replace(/\/+$/, "")}${path}`;
}

/**
 * 将模型返回的工具参数规范化为 Record。
 * 处理 Ollama 返回 JSON 字符串而 OpenAI 返回已解析对象的不一致。
 */
export function normalizeArguments(value: unknown): Record<string, unknown> {
  if (typeof value === "string") {
    try {
      const parsed = JSON.parse(value) as unknown;
      return isRecord(parsed) ? parsed : {};
    } catch {
      return {};
    }
  }
  return isRecord(value) ? value : {};
}

/**
 * 从模型 API 错误响应中提取可读消息。
 */
export function extractErrorMessage(body: { error?: string | { message?: string } }, fallback: string): string {
  if (typeof body.error === "string") {
    return body.error;
  }
  if (body.error?.message) {
    return body.error.message;
  }
  return fallback;
}

/**
 * 从错误消息中脱敏 API key，防止泄露到日志。
 */
export function maskSecret(message: string, secret: string): string {
  return secret ? message.split(secret).join("[redacted]") : message;
}
