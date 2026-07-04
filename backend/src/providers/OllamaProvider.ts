/**
 * 文件功能：提供 Ollama Provider 的真实 HTTP 调用实现。
 * 边界说明：Provider 只负责模型接口适配，不读取 Vault，也不记录完整提示词。
 */

import { extractErrorMessage, isRecord, joinUrl, normalizeArguments, toProviderTools } from "@knomate/shared";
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
      const stream = request.onDelta !== undefined;
      const response = await (this.config.fetch ?? fetch)(joinUrl(this.config.baseUrl, "/api/chat"), {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          model: this.config.model,
          messages: request.messages,
          tools: Array.isArray(request.tools) ? toProviderTools(request.tools as Parameters<typeof toProviderTools>[0]) : undefined,
          stream
        }),
        signal: controller.signal
      });

      if (!response.ok) {
        const body = await response.json().catch(() => ({})) as OllamaChatResponse;
        throw new Error(extractErrorMessage(body, `Ollama request failed with status ${response.status}`));
      }

      if (stream && request.onDelta) {
        return this.readStream(response, request.onDelta);
      }

      const body = (await response.json()) as OllamaChatResponse;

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

  private async readStream(response: Response, onDelta: (content: string) => void): Promise<ProviderResponse> {
    if (!response.body) {
      throw new Error("Ollama stream response has no body");
    }
    const reader = response.body.getReader();
    const decoder = new TextDecoder();
    let fullContent = "";
    let streamToolCalls: Array<{ id?: string; function: { name: string; arguments: unknown } }> | undefined;
    let chunkCount = 0;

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
        try {
          const chunk = JSON.parse(trimmed) as OllamaStreamChunk;
          chunkCount += 1;
          // 流式传输中检测到错误（如模型不支持 tools）
          if (chunk.error) {
            const errMsg = typeof chunk.error === "string" ? chunk.error : chunk.error.message ?? "Ollama stream error";
            throw new Error(errMsg);
          }
          if (chunk.message?.content) {
            fullContent += chunk.message.content;
            onDelta(chunk.message.content);
          }
          if (chunk.message?.tool_calls) {
            streamToolCalls = chunk.message.tool_calls;
          }
        } catch {
          // 跳过无法解析的流块
        }
      }
    }

    if (streamToolCalls && streamToolCalls.length > 0) {
      const result: ProviderResponse = {
        type: "tool_calls",
        toolCalls: streamToolCalls.map((tc, index) => ({
          callId: tc.id ?? `ollama-call-${index + 1}`,
          tool: tc.function.name,
          arguments: normalizeArguments(tc.function.arguments)
        }))
      };
      if (fullContent) {
        result.content = fullContent;
      }
      return result;
    }

    if (!fullContent.trim()) {
      console.error("[knomate-backend] Ollama stream returned empty content", {
        chunkCount,
        hasToolCalls: streamToolCalls !== undefined,
        model: this.config.model
      });
    }

    return { type: "final", content: fullContent };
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

type OllamaStreamChunk = {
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
  done?: boolean;
  error?: string | { message?: string };
};
