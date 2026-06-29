/**
 * 文件功能：管理插件侧 WebSocket 事件进入状态层和工具执行层的逻辑。
 * 边界说明：这里不直接操作 DOM，也不直接写 Vault；写入必须通过确认流程。
 */

import {
  createKnoMateError,
  validateEventEnvelope,
  type ToolCallEnvelope,
  type ToolResultEnvelope,
  type WritePreviewPayload
} from "@knomate/shared";
import { type ChatState, reduceChatEvent } from "../chat/chatState";

export type ConnectionState = "disconnected" | "connecting" | "connected" | "reconnecting";

export type KnoMateClientState = {
  connection: ConnectionState;
  chat: ChatState;
  pendingWritePreview?: WritePreviewPayload;
};

export type KnoMateClientHooks = {
  executeTool?(call: ToolCallEnvelope): Promise<ToolResultEnvelope>;
};

export type KnoMateClientController = {
  readonly state: KnoMateClientState;
  receive(event: Record<string, unknown>): Promise<void>;
};

/**
 * 创建 WebSocket 客户端控制器。
 * @param initialChat 初始聊天状态
 * @param hooks 工具执行和写回 UI 可注入的边界
 * @returns 可接收后端事件并更新状态的控制器
 */
export function createKnoMateClientController(initialChat: ChatState, hooks: KnoMateClientHooks = {}): KnoMateClientController {
  // TODO: 接入真实 WebSocket transport，提供 sendUserMessage/sendToolResult/sendWriteDecision 方法并处理重连队列。
  const state: KnoMateClientState = {
    connection: "disconnected",
    chat: initialChat
  };

  return {
    get state() {
      return state;
    },

    async receive(event) {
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
      } else if (event.event === "tool_call") {
        await dispatchToolCall(event, state, hooks);
      } else if (event.event === "write_preview") {
        state.pendingWritePreview = event.preview as WritePreviewPayload;
        state.chat = reduceChatEvent(state.chat, { event: "task_status", status: "waiting_write_confirm" });
      } else if (event.event !== "heartbeat") {
        state.chat = reduceChatEvent(state.chat, {
          event: "error",
          error: createKnoMateError("INVALID_EVENT", `Unhandled backend event: ${String(event.event)}`)
        });
      }
    }
  };
}

async function dispatchToolCall(
  event: Record<string, unknown>,
  state: KnoMateClientState,
  hooks: KnoMateClientHooks
): Promise<void> {
  if (!hooks.executeTool) {
    state.chat = reduceChatEvent(state.chat, {
      event: "error",
      error: createKnoMateError("WEBSOCKET_DISCONNECTED", "tool_call received before plugin tool executor is configured")
    });
    return;
  }

  await hooks.executeTool({
    taskId: String(event.taskId),
    callId: String(event.callId),
    tool: String(event.tool),
    arguments: isRecord(event.arguments) ? event.arguments : {}
  });
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}
