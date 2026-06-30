/**
 * 文件功能：管理单个用户任务的产品层生命周期。
 * 边界说明：Loop 发布任务状态并调用 Runner，不直接处理 Vault 写入。
 */

import type { TaskStatus, WritePreviewPayload } from "@knomate/shared";
import type { AgentRunner } from "./AgentRunner";
import type { SessionStore } from "./SessionStore";
import type { ChatMessage } from "../providers/Provider";

export type AgentLoopEvents = {
  onStatus(status: TaskStatus): void;
  onMessage(content: string): void;
  onDelta?(content: string): void;
  onToolCall?(tool: string): void;
  onWritePreview?(preview: WritePreviewPayload): void;
};

/**
 * 单次 Agent 任务编排器，负责把 Runner 结果转换成 UI 可消费的事件。
 */
export class AgentLoop {
  constructor(
    private readonly runner: AgentRunner,
    private readonly events: AgentLoopEvents,
    private readonly sessionStore?: SessionStore
  ) {}

  /**
   * 执行一次用户消息任务。
   * @param content 用户输入内容
   * @param taskId 可选任务标识
   * @returns Runner 的最终结果
   */
  async runUserMessage(content: string, taskId?: string) {
    this.events.onStatus("calling_model");
    const session = taskId && this.sessionStore ? this.sessionStore.getOrCreate(taskId) : undefined;
    const userMessage: ChatMessage = { role: "user", content };
    const messages: ChatMessage[] = [...(session?.messages ?? []), userMessage];
    const request: Parameters<AgentRunner["run"]>[0] = { messages };
    if (taskId !== undefined) {
      request.taskId = taskId;
    }
    if (this.events.onDelta) {
      request.onDelta = this.events.onDelta;
    }
    if (this.events.onToolCall) {
      request.onToolCall = this.events.onToolCall;
    }
    const result = await this.runner.run(request);

    for (const toolResult of result.toolResults) {
      if (toolResult.ok && isWritePreviewResult(toolResult.result)) {
        this.events.onWritePreview?.(toolResult.result.preview);
      }
    }

    if (result.ok) {
      session?.messages.push(userMessage, { role: "assistant", content: result.content });
      this.events.onMessage(result.content);
      this.events.onStatus("completed");
    } else {
      this.events.onStatus("failed");
    }
    return result;
  }
}

function isWritePreviewResult(value: unknown): value is { preview: WritePreviewPayload } {
  if (typeof value !== "object" || value === null || !("preview" in value)) {
    return false;
  }
  const preview = (value as { preview?: unknown }).preview;
  return typeof preview === "object" && preview !== null;
}
