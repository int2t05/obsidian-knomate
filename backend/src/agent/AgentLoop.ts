/**
 * 文件功能：管理单个用户任务的产品层生命周期。
 * 边界说明：Loop 发布任务状态并调用 Runner，不直接处理 Vault 写入。
 */

import type { TaskStatus } from "@knomate/shared";
import type { AgentRunner } from "./AgentRunner";
import type { ChatMessage } from "../providers/Provider";

export type AgentLoopEvents = {
  onStatus(status: TaskStatus): void;
  onMessage(content: string): void;
};

export class AgentLoop {
  constructor(
    private readonly runner: AgentRunner,
    private readonly events: AgentLoopEvents
  ) {}

  /**
   * 执行一次用户消息任务。
   * @param content 用户输入内容
   * @returns Runner 的最终结果
   */
  async runUserMessage(content: string, taskId?: string) {
    this.events.onStatus("calling_model");
    const messages: ChatMessage[] = [{ role: "user", content }];
    const result = await this.runner.run(taskId === undefined ? { messages } : { taskId, messages });
    if (result.ok) {
      this.events.onMessage(result.content);
      this.events.onStatus("completed");
    } else {
      this.events.onStatus("failed");
    }
    return result;
  }
}
