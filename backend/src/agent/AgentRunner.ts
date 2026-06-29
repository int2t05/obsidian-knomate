/**
 * 文件功能：执行模型调用和工具循环。
 * 边界说明：Runner 只通过 ToolRegistry 执行工具，不直接访问插件或 Vault。
 */

import { createKnoMateError, type ToolResultEnvelope } from "@knomate/shared";
import type { AgentProvider, ChatMessage } from "../providers/Provider";
import type { ToolRegistry } from "../tools/ToolRegistry";

export type AgentRunnerOptions = {
  provider: AgentProvider;
  toolRegistry: ToolRegistry;
  maxToolLoops: number;
};

export type AgentRunnerRequest = {
  taskId?: string;
  messages: ChatMessage[];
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

      for (let loop = 0; loop <= options.maxToolLoops; loop += 1) {
        if (loop === options.maxToolLoops) {
          return {
            ok: false,
            error: createKnoMateError("TOOL_LOOP_LIMIT_EXCEEDED", "工具循环次数超过限制"),
            toolResults
          };
        }

        let response;
        try {
          response = await options.provider.chat({ messages, tools: options.toolRegistry.listTools() });
        } catch (error) {
          return {
            ok: false,
            error: createKnoMateError("MODEL_REQUEST_FAILED", String(error)),
            toolResults
          };
        }
        if (response.type === "final") {
          return { ok: true, content: response.content, toolResults };
        }

        for (const toolCall of response.toolCalls) {
          const result = await options.toolRegistry.execute({
            taskId,
            callId: toolCall.callId,
            tool: toolCall.tool,
            arguments: toolCall.arguments
          });
          toolResults.push(result);
          messages.push({
            role: "tool",
            toolCallId: toolCall.callId,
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
