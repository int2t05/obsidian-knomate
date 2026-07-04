/**
 * 文件功能：定义后端模型 Provider 的统一接口。
 * 边界说明：Provider 只负责模型调用格式，不读取 Vault，也不保存 API key 到日志。
 */

import type { ToolCallEnvelope } from "@knomate/shared";

export type ChatMessage = {
  role: "system" | "user" | "assistant" | "tool";
  content: string;
  /** OpenAI/Ollama API 蛇形字段，模板化消息时用 */
  tool_call_id?: string;
  /** assistant 消息中的工具调用列表 */
  tool_calls?: Array<{
    id: string;
    type: "function";
    function: { name: string; arguments: string };
  }>;
};

export type ProviderRequest = {
  messages: ChatMessage[];
  tools?: unknown[];
  onDelta?: (content: string) => void;
};

export type ProviderResponse =
  | {
      type: "final";
      content: string;
      usage?: unknown;
    }
  | {
      type: "tool_calls";
      toolCalls: Array<Omit<ToolCallEnvelope, "taskId">>;
      content?: string;
    };

export type AgentProvider = {
  readonly name: string;
  chat(request: ProviderRequest): Promise<ProviderResponse>;
};
