/**
 * 文件功能：管理插件侧 WebSocket 客户端事件进入状态层的逻辑。
 * 边界说明：这里不直接操作 DOM，也不直接执行 Vault 写入。
 */

import { createKnoMateError, validateEventEnvelope } from "@knomate/shared";
import { type ChatState, reduceChatEvent } from "../chat/chatState";

export type ConnectionState = "disconnected" | "connecting" | "connected" | "reconnecting";

export type KnoMateClientState = {
  connection: ConnectionState;
  chat: ChatState;
};

export type KnoMateClientController = {
  readonly state: KnoMateClientState;
  receive(event: Record<string, unknown>): void;
};

/**
 * 创建 WebSocket 客户端控制器。
 * @param initialChat 初始聊天状态
 * @returns 可接收后端事件并更新状态的控制器
 */
export function createKnoMateClientController(initialChat: ChatState): KnoMateClientController {
  const state: KnoMateClientState = {
    connection: "disconnected",
    chat: initialChat
  };

  return {
    get state() {
      return state;
    },

    receive(event) {
      const validation = validateEventEnvelope(event);
      if (!validation.ok) {
        state.chat = reduceChatEvent(state.chat, { event: "error", error: validation.error });
        return;
      }

      if (event.event === "ready") {
        state.connection = "connected";
      } else if (event.event === "delta" && typeof event.content === "string") {
        state.chat = reduceChatEvent(state.chat, { event: "delta", content: event.content });
      } else if (event.event === "message" && typeof event.content === "string") {
        state.chat = reduceChatEvent(state.chat, { event: "message", content: event.content });
      } else if (event.event === "task_status" && typeof event.status === "string") {
        state.chat = reduceChatEvent(state.chat, { event: "task_status", status: event.status as never });
      } else if (event.event === "error") {
        state.chat = reduceChatEvent(state.chat, { event: "error", error: event.error as never });
      } else if (event.event !== "heartbeat") {
        // TODO: 接入 tool_call 和 write_preview 事件分发到插件工具执行器和写回确认 UI。
        state.chat = reduceChatEvent(state.chat, {
          event: "error",
          error: createKnoMateError("INVALID_EVENT", `当前客户端骨架暂未处理事件: ${String(event.event)}`)
        });
      }
    }
  };
}
