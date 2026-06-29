/**
 * 文件功能：管理侧边栏聊天和任务状态的纯状态逻辑。
 * 边界说明：状态层不直接操作 DOM，真实 UI 只订阅状态变化。
 */

import type { KnoMateError, TaskStatus } from "@knomate/shared";

export type ChatMessage = {
  role: "user" | "assistant";
  content: string;
};

export type ChatState = {
  messages: ChatMessage[];
  streamingContent: string;
  status: TaskStatus;
  lastError?: KnoMateError;
};

export type ChatEvent =
  | { event: "user_message"; content: string }
  | { event: "delta"; content: string }
  | { event: "message"; content: string }
  | { event: "task_status"; status: TaskStatus }
  | { event: "error"; error: KnoMateError };

/**
 * 创建初始聊天状态。
 * @returns 空消息和 idle 状态
 */
export function createChatState(): ChatState {
  return {
    messages: [],
    streamingContent: "",
    status: "idle"
  };
}

/**
 * 根据事件生成下一版聊天状态。
 * @param state 当前状态
 * @param event 后端或 UI 事件
 * @returns 新状态对象
 */
export function reduceChatEvent(state: ChatState, event: ChatEvent): ChatState {
  if (event.event === "user_message") {
    return { ...state, messages: [...state.messages, { role: "user", content: event.content }] };
  }

  if (event.event === "delta") {
    return { ...state, streamingContent: state.streamingContent + event.content };
  }

  if (event.event === "message") {
    return {
      ...state,
      streamingContent: "",
      messages: [...state.messages, { role: "assistant", content: event.content }]
    };
  }

  if (event.event === "task_status") {
    return { ...state, status: event.status };
  }

  return { ...state, lastError: event.error };
}
