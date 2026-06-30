/**
 * 文件功能：提供 Ollama Provider 的真实 HTTP 调用实现。
 * 边界说明：Provider 只负责模型接口适配，不读取 Vault，也不记录完整提示词。
 */

import type { AgentProvider, ProviderRequest, ProviderResponse } from "./Provider";

export type OllamaProviderConfig = {
  baseUrl: string;
  model: string;
  timeoutMs: number;
  fetch?: typeof fetch;
};

/**
 * Ollama chat Provider，负责把 `/api/chat` 响应转换成统一运行时格式。
 */
export class OllamaProvider implements AgentProvider {
  readonly name = "ollama";

  constructor(readonly config: OllamaProviderConfig) {}

  /**
   * 调用 Ollama /api/chat，并把返回内容映射为统一 ProviderResponse。
   * @param request 模型消息和工具 schema
   * @returns 统一的最终回答或工具调用结果
   */
  async chat(request: ProviderRequest): Promise<ProviderResponse> {
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), this.config.timeoutMs);
    timeout.unref?.();

    try {
      const response = await (this.config.fetch ?? fetch)(joinUrl(this.config.baseUrl, "/api/chat"), {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          model: this.config.model,
          messages: request.messages,
          tools: request.tools,
          stream: false
        }),
        signal: controller.signal
      });

      const body = (await response.json()) as OllamaChatResponse;
      if (!response.ok) {
        throw new Error(extractErrorMessage(body, `Ollama request failed with status ${response.status}`));
      }

      const toolCalls = body.message?.tool_calls ?? [];
      if (toolCalls.length > 0) {
        const result: ProviderResponse = {
          type: "tool_calls",
          toolCalls: toolCalls.map((toolCall, index) => ({
            callId: toolCall.id ?? `ollama-call-${index + 1}`,
            tool: toolCall.function.name,
            arguments: normalizeArguments(toolCall.function.arguments)
          }))
        };
        if (body.message?.content !== undefined) {
          result.content = body.message.content;
        }
        return result;
      }

      return { type: "final", content: body.message?.content ?? "", usage: body.usage };
    } finally {
      clearTimeout(timeout);
    }
  }
}

type OllamaChatResponse = {
  message?: {
    content?: string;
    tool_calls?: Array<{
      id?: string;
      function: {
        name: string;
        arguments: unknown;
      };
    }>;
  };
  usage?: unknown;
  error?: string | { message?: string };
};

function joinUrl(baseUrl: string, path: string): string {
  return `${baseUrl.replace(/\/+$/, "")}${path}`;
}

function normalizeArguments(value: unknown): Record<string, unknown> {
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

function extractErrorMessage(body: OllamaChatResponse, fallback: string): string {
  if (typeof body.error === "string") {
    return body.error;
  }
  if (body.error?.message) {
    return body.error.message;
  }
  return fallback;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}
