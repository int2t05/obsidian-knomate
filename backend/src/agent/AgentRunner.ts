/**
 * 文件功能：执行模型调用和工具循环。
 * 边界说明：Runner 只通过 ToolRegistry 执行工具，不直接访问插件或 Vault。
 */

import { createKnoMateError, type ToolResultEnvelope } from "@knomate/shared";
import type { AgentProvider, ChatMessage } from "../providers/Provider";
import type { ToolRegistry } from "../tools/ToolRegistry";

export type AgentRunnerOptions = {
  provider: AgentProvider | undefined;
  toolRegistry: ToolRegistry;
  maxToolLoops: number;
  onDelta?: (content: string) => void;
  onToolCall?: (tool: string) => void;
};

export type AgentRunnerRequest = {
  taskId?: string;
  messages: ChatMessage[];
  onDelta?: (content: string) => void;
  onToolCall?: (tool: string) => void;
};

export type AgentRunnerResult =
  | {
      ok: true;
      content: string;
      toolResults: ToolResultEnvelope[];
    }
  | {
      ok: false;
      error: ReturnType<typeof createKnoMateError>;
      toolResults: ToolResultEnvelope[];
    };

export type AgentRunner = {
  run(request: AgentRunnerRequest): Promise<AgentRunnerResult>;
};

/**
 * 创建 AgentRunner。
 * @param options Provider、工具注册器和循环限制
 * @returns 可执行单次任务的 Runner
 */
export function createAgentRunner(options: AgentRunnerOptions): AgentRunner {
  return {
    async run(request) {
      const taskId = request.taskId ?? "task";
      const messages = [...request.messages];
      const toolResults: ToolResultEnvelope[] = [];
      const onDelta = request.onDelta ?? options.onDelta;

      for (let loop = 0; loop < options.maxToolLoops; loop += 1) {
        const response = await callProvider(options, messages, toolResults, onDelta);
        if (!response.ok) {
          return response;
        }

        if (response.value.type === "final") {
          if (!response.value.content.trim()) {
            return {
              ok: false,
              error: createKnoMateError("MODEL_REQUEST_FAILED", "Model returned empty final content"),
              toolResults
            };
          }
          return { ok: true, content: response.value.content, toolResults };
        }

        if (response.value.toolCalls.length === 0) {
          return {
            ok: false,
            error: createKnoMateError("MODEL_REQUEST_FAILED", "Model returned an empty tool_calls array"),
            toolResults
          };
        }

        const reportTool = request.onToolCall ?? options.onToolCall;
        for (const tc of response.value.toolCalls) {
          reportTool?.(tc.tool);
        }

        // 将 assistant 的 tool_calls 消息写入历史，确保 API 看到完整上下文
        messages.push({
          role: "assistant",
          content: response.value.content ?? "",
          tool_calls: response.value.toolCalls.map((tc) => ({
            id: tc.callId,
            type: "function" as const,
            function: { name: tc.tool, arguments: JSON.stringify(tc.arguments) }
          }))
        });

        const results = await Promise.all(
          response.value.toolCalls.map(async (toolCall) => executeToolCall(options, taskId, toolCall))
        );
        for (const result of results) {
          toolResults.push(result);
          messages.push({
            role: "tool",
            tool_call_id: result.callId,
            content: JSON.stringify(result)
          });
        }
      }

      return {
        ok: false,
        error: createKnoMateError("TOOL_LOOP_LIMIT_EXCEEDED", "工具循环次数超过限制"),
        toolResults
      };
    }
  };
}

async function callProvider(
  options: AgentRunnerOptions,
  messages: ChatMessage[],
  toolResults: ToolResultEnvelope[],
  onDelta: ((content: string) => void) | undefined
) {
  if (!options.provider) {
    return {
      ok: false as const,
      error: createKnoMateError(
        "MODEL_CONFIG_MISSING",
        "聊天模型未配置，请在 KnoMate 设置中选择 Provider 并填写模型名称"
      ),
      toolResults: []
    };
  }
  try {
    const request: Parameters<AgentProvider["chat"]>[0] = {
      messages,
      tools: options.toolRegistry.listTools()
    };
    if (onDelta) {
      request.onDelta = onDelta;
    }
    return { ok: true as const, value: await options.provider.chat(request) };
  } catch (error) {
    return {
      ok: false as const,
      error: createKnoMateError("MODEL_REQUEST_FAILED", String(error)),
      toolResults
    };
  }
}

async function executeToolCall(
  options: AgentRunnerOptions,
  taskId: string,
  toolCall: { callId: string; tool: string; arguments: Record<string, unknown> }
): Promise<ToolResultEnvelope> {
  try {
    return await options.toolRegistry.execute({
      taskId,
      callId: toolCall.callId,
      tool: toolCall.tool,
      arguments: toolCall.arguments
    });
  } catch (error) {
    return {
      taskId,
      callId: toolCall.callId,
      ok: false,
      error: createKnoMateError("MODEL_REQUEST_FAILED", String(error))
    };
  }
}
