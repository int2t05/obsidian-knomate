/**
 * 文件功能：提供 OpenAI-compatible Provider 的真实 HTTP 调用实现。
 * 边界说明：API key 只用于请求头，错误信息必须脱敏后再向外抛出。
 */

import { extractErrorMessage, isRecord, joinUrl, maskSecret, normalizeArguments, toProviderTools } from "@knomate/shared";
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
          tools: Array.isArray(request.tools) ? toProviderTools(request.tools as Parameters<typeof toProviderTools>[0]) : undefined,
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
    const toolCallAccumulator = new Map<number, { id: string; name: string; arguments: string }>();
    let rawChunks = 0;
    let parsedChunks = 0;

    while (true) {
      const { done, value } = await reader.read();
      if (done) {
        break;
      }
      const text = decoder.decode(value, { stream: true });
      for (const line of text.split("\n")) {
        const trimmed = line.trim();
        if (!trimmed) {
          continue;
        }
        rawChunks += 1;

        // 兼容两种流式格式：SSE（data: {...}）和 NDJSON（裸 JSON 行）
        const jsonStr = trimmed.startsWith("data: ") ? trimmed.slice(6) : trimmed;
        if (jsonStr === "[DONE]") {
          continue;
        }

        try {
          const chunk = JSON.parse(jsonStr) as OpenAIStreamChunk;
          parsedChunks += 1;

          // 流式传输中检测到错误
          if (chunk.error) {
            const errMsg = typeof chunk.error === "string" ? chunk.error : chunk.error.message ?? "OpenAI stream error";
            throw new Error(maskSecret(errMsg, this.config.apiKey));
          }

          // 流式格式使用 delta，非流式使用 message，此处兼容两种字段名
          const choice = chunk.choices?.[0];
          const delta = choice?.delta ?? choice?.message;

          // 文本增量
          if (delta?.content) {
            fullContent += delta.content;
            onDelta(delta.content);
          }

          // 工具调用增量
          if (delta?.tool_calls) {
            for (const tc of delta.tool_calls) {
              const index = typeof tc.index === "number" ? tc.index : toolCallAccumulator.size;
              const existing = toolCallAccumulator.get(index) ?? { id: "", name: "", arguments: "" };
              if (tc.id) { existing.id = tc.id; }
              if (tc.function?.name) { existing.name += tc.function.name; }
              if (tc.function?.arguments) { existing.arguments += typeof tc.function.arguments === "string" ? tc.function.arguments : ""; }
              toolCallAccumulator.set(index, existing);
            }
          }
        } catch {
          // 跳过无法解析的行
        }
      }
    }

    // 流式传输中出现的工具调用
    if (toolCallAccumulator.size > 0) {
      const toolCalls = Array.from(toolCallAccumulator.values()).map((tc, index) => ({
        callId: tc.id || `openai-call-${index + 1}`,
        tool: tc.name,
        arguments: normalizeArguments(tc.arguments)
      }));
      const result: ProviderResponse = {
        type: "tool_calls",
        toolCalls
      };
      if (fullContent) {
        result.content = fullContent;
      }
      return result;
    }

    if (!fullContent.trim()) {
      console.error("[knomate-backend] OpenAI stream returned empty content", {
        rawChunks,
        parsedChunks,
        model: this.config.model,
        baseUrl: maskSecret(this.config.baseUrl, this.config.apiKey)
      });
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

/** 流式块，兼容 delta（标准 OpenAI SSE）和 message（部分兼容实现）两种字段名 */
type OpenAIStreamChunk = {
  choices?: Array<{
    delta?: {
      content?: string | null;
      tool_calls?: Array<{
        index?: number;
        id?: string;
        function?: {
          name?: string;
          arguments?: string;
        };
      }>;
    };
    message?: {
      content?: string | null;
      tool_calls?: Array<{
        index?: number;
        id?: string;
        function?: {
          name?: string;
          arguments?: string;
        };
      }>;
    };
  }>;
  error?: { message?: string } | string;
};

