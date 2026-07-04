/**
 * 文件功能：管理单个用户任务的产品层生命周期。
 * 边界说明：Loop 发布任务状态并调用 Runner，不直接处理 Vault 写入。
 * 多轮对话上下文由插件端管理，通过 history 参数传入。
 */

import type { TaskStatus, WritePreviewPayload } from "@knomate/shared";
import type { AgentRunner } from "./AgentRunner";
import type { ChatMessage } from "../providers/Provider";

export type AgentLoopEvents = {
  onStatus(status: TaskStatus): void;
  onMessage(content: string): void;
  onDelta?(content: string): void;
  onToolCall?(tool: string): void;
  onWritePreview?(preview: WritePreviewPayload): void;
};

/**
 * 系统提示词，定义 KnoMate Agent 的角色、能力和行为约束。
 * 每次对话作为第一条消息注入，确保模型理解上下文。
 */
const SYSTEM_PROMPT: ChatMessage = {
  role: "system",
  content: [
    "你是 KnoMate，一个运行在 Obsidian 中的个人知识库助手。",
    "",
    "## 能力",
    "- 读取当前笔记（read_current_note）：获取用户正在查看的笔记内容",
    "- 检索笔记（search_notes）：在知识库中搜索相关片段，返回标题、路径和内容",
    "- 按路径读取（get_note_by_path）：打开指定路径的完整笔记",
    "- 联网搜索（web_search）：查询实时信息（需用户启用）",
    "- 写回建议（propose_note_write）：生成新笔记或补充内容，需用户确认后才写入",
    "",
    "## 行为准则",
    "- 优先使用 search_notes 查找相关知识后再回答，引用来源时注明笔记标题或路径",
    "- 联网搜索结果需标注 URL 来源",
    "- 写回前先展示预览，等用户确认，不得擅自修改 Vault",
    "- 回答简洁、结构化，使用 Markdown 格式",
    "- 无法确定时诚实说明，不编造信息"
  ].join("\n")
};

/**
 * 单次 Agent 任务编排器，负责把 Runner 结果转换成 UI 可消费的事件。
 */
export class AgentLoop {
  constructor(
    private readonly runner: AgentRunner,
    private readonly events: AgentLoopEvents
  ) {}

  /**
   * 执行一次用户消息任务。
   * @param content 用户输入内容
   * @param taskId 可选任务标识
   * @param history 插件端传来的历史消息（多轮对话上下文）
   * @returns Runner 的最终结果
   */
  async runUserMessage(content: string, taskId?: string, history?: ChatMessage[]) {
    this.events.onStatus("calling_model");
    const userMessage: ChatMessage = { role: "user", content };
    // history 列表中可能已含 system 消息（多轮对话复用时），仅在没有时才注入
    const hasSystem = history?.some((m) => m.role === "system");
    const messages: ChatMessage[] = [
      ...(hasSystem ? [] : [SYSTEM_PROMPT]),
      ...(history ?? []),
      userMessage
    ];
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
