/**
 * 文件功能：提供 OpenAI-compatible Provider 的真实 HTTP 调用实现。
 * 边界说明：API key 只用于请求头，错误信息必须脱敏后再向外抛出。
 */

import type { AgentProvider, ProviderRequest, ProviderResponse } from "./Provider";

export type OpenAICompatibleProviderConfig = {
  baseUrl: string;
  apiKey: string;
  model: string;
  timeoutMs: number;
  fetch?: typeof fetch;
};

/**
 * OpenAI-compatible chat Provider，负责把 chat completions 响应映射为统一运行时格式。
 */
export class OpenAICompatibleProvider implements AgentProvider {
  readonly name = "openai-compatible";

  constructor(readonly config: OpenAICompatibleProviderConfig) {}

  /**
   * 调用 OpenAI-compatible chat completions，并映射统一 ProviderResponse。
   * @param request 模型消息和工具 schema
   * @returns 统一的最终回答或工具调用结果
   */
  async chat(request: ProviderRequest): Promise<ProviderResponse> {
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), this.config.timeoutMs);
    timeout.unref?.();

    try {
      const stream = request.onDelta !== undefined;
      const response = await (this.config.fetch ?? fetch)(joinUrl(this.config.baseUrl, "/chat/completions"), {
        method: "POST",
        headers: {
          "authorization": `Bearer ${this.config.apiKey}`,
          "content-type": "application/json"
        },
        body: JSON.stringify({
          model: this.config.model,
          messages: request.messages,
          tools: request.tools,
          stream
        }),
        signal: controller.signal
      });

      if (!response.ok) {
        const body = await response.json().catch(() => ({})) as OpenAIChatResponse;
        throw new Error(maskSecret(extractErrorMessage(body, `OpenAI-compatible request failed with status ${response.status}`), this.config.apiKey));
      }

      if (stream && request.onDelta) {
        return this.readStream(response, request.onDelta);
      }

      const body = (await response.json()) as OpenAIChatResponse;
      const message = body.choices?.[0]?.message;
      const toolCalls = message?.tool_calls ?? [];
      if (toolCalls.length > 0) {
        const result: ProviderResponse = {
          type: "tool_calls",
          toolCalls: toolCalls.map((toolCall, index) => ({
            callId: toolCall.id ?? `openai-call-${index + 1}`,
            tool: toolCall.function.name,
            arguments: normalizeArguments(toolCall.function.arguments)
          }))
        };
        if (typeof message?.content === "string") {
          result.content = message.content;
        }
        return result;
      }

      return { type: "final", content: message?.content ?? "", usage: body.usage };
    } finally {
      clearTimeout(timeout);
    }
  }

  private async readStream(response: Response, onDelta: (content: string) => void): Promise<ProviderResponse> {
    if (!response.body) {
      throw new Error("OpenAI stream response has no body");
    }
    const reader = response.body.getReader();
    const decoder = new TextDecoder();
    let fullContent = "";

    while (true) {
      const { done, value } = await reader.read();
      if (done) {
        break;
      }
      const text = decoder.decode(value, { stream: true });
      for (const line of text.split("\n")) {
        const trimmed = line.trim();
        if (!trimmed.startsWith("data: ")) {
          continue;
        }
        const data = trimmed.slice(6);
        if (data === "[DONE]") {
          continue;
        }
        try {
          const chunk = JSON.parse(data) as OpenAIChatResponse;
          const delta = chunk.choices?.[0]?.message?.content;
          if (delta) {
            fullContent += delta;
            onDelta(delta);
          }
        } catch {
          // 跳过无法解析的流块
        }
      }
    }

    return { type: "final", content: fullContent };
  }
}

type OpenAIChatResponse = {
  choices?: Array<{
    message?: {
      content?: string | null;
      tool_calls?: Array<{
        id?: string;
        function: {
          name: string;
          arguments: unknown;
        };
      }>;
    };
  }>;
  usage?: unknown;
  error?: { message?: string } | string;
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

function extractErrorMessage(body: OpenAIChatResponse, fallback: string): string {
  if (typeof body.error === "string") {
    return body.error;
  }
  if (body.error?.message) {
    return body.error.message;
  }
  return fallback;
}

function maskSecret(message: string, secret: string): string {
  return secret ? message.split(secret).join("[redacted]") : message;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}
