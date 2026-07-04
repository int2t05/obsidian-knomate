/**
 * 文件功能：管理插件侧 WebSocket 连接、协议事件分发和工具结果回传。
 * 边界说明：这里不直接操作 DOM，也不直接写 Vault；写入必须通过确认流程。
 */

import {
  createKnoMateError,
  isRecord,
  type KnoMateError,
  validateEventEnvelope,
  type PluginEvent,
  type ToolCallEnvelope,
  type ToolResultEnvelope,
  type WritePreviewPayload
} from "@knomate/shared";
import { createChatState, type ChatState, reduceChatEvent } from "../chat/chatState";

export type ConnectionState = "disconnected" | "connecting" | "connected" | "reconnecting";

export type KnoMateClientState = {
  connection: ConnectionState;
  chat: ChatState;
  pendingWritePreview: PendingWritePreview | undefined;
};

export type PendingWritePreview = {
  taskId: string;
  preview: WritePreviewPayload;
};

export type KnoMateSocketLike = {
  addEventListener(type: string, listener: (event: unknown) => void): void;
  send(data: string): void;
  close(): void;
};

export type KnoMateClientHooks = {
  createSocket?(url: string): KnoMateSocketLike;
  executeTool?(call: ToolCallEnvelope): Promise<ToolResultEnvelope>;
  sendToolResult?(result: ToolResultEnvelope): Promise<void> | void;
  sendWriteDecision?(decision: WriteDecisionInput): Promise<void> | void;
  handleWriteDecision?(input: LocalWriteDecisionInput): Promise<LocalWriteDecisionResult>;
  /** 多轮对话携带的历史轮数（每轮 = user + assistant），默认 10 */
  contextTurns?: number;
};

export type WriteDecisionInput = {
  taskId: string;
  accepted: boolean;
  proposalId?: string;
};

export type LocalWriteDecisionInput = {
  accepted: boolean;
  preview: WritePreviewPayload;
};

export type LocalWriteDecisionResult =
  | { ok: true; path: string }
  | { ok: false; error: KnoMateError };

export type KnoMateClientController = {
  readonly state: KnoMateClientState;
  connect(url: string): void;
  close(): void;
  subscribe(listener: () => void): () => void;
  sendUserMessage(content: string, taskId?: string): Promise<void>;
  sendToolResult(result: ToolResultEnvelope): Promise<void>;
  sendWriteDecision(decision: WriteDecisionInput): Promise<void>;
  acceptWritePreview(taskId: string): Promise<void>;
  rejectWritePreview(taskId: string): Promise<void>;
  clearChat(): void;
  /** 替换整个聊天状态（会话切换时用） */
  loadMessages(chat: ChatState): void;
  receive(event: Record<string, unknown>): Promise<void>;
};

/**
 * 创建 WebSocket 客户端控制器。
 * @param initialChat 初始聊天状态
 * @param hooks 工具执行和传输层可注入边界
 * @returns 可连接后端、发送插件事件并接收后端事件的控制器
 */
export function createKnoMateClientController(initialChat: ChatState, hooks: KnoMateClientHooks = {}): KnoMateClientController {
  let socket: KnoMateSocketLike | undefined;
  const listeners = new Set<() => void>();
  const state: KnoMateClientState = {
    connection: "disconnected",
    chat: initialChat,
    pendingWritePreview: undefined
  };

  const controller: KnoMateClientController = {
    get state() {
      return state;
    },

    connect(url) {
      socket?.close();
      state.connection = "connecting";
      notifyListeners(listeners);
      socket = createSocket(url, hooks);
      socket.addEventListener("open", () => {
        state.connection = "connected";
        notifyListeners(listeners);
      });
      socket.addEventListener("close", () => {
        state.connection = "disconnected";
        notifyListeners(listeners);
      });
      socket.addEventListener("error", () => {
        state.connection = "disconnected";
        state.chat = reduceChatEvent(state.chat, {
          event: "error",
          error: createKnoMateError("WEBSOCKET_DISCONNECTED", "WebSocket connection failed")
        });
        notifyListeners(listeners);
      });
      socket.addEventListener("message", (event) => {
        const payload = readSocketMessage(event);
        if (!payload.ok) {
          state.chat = reduceChatEvent(state.chat, { event: "error", error: payload.error });
          notifyListeners(listeners);
          return;
        }
        void controller.receive(payload.value);
      });
    },

    close() {
      socket?.close();
      socket = undefined;
      state.connection = "disconnected";
      notifyListeners(listeners);
    },

    clearChat() {
      state.chat = createChatState();
      state.pendingWritePreview = undefined;
      notifyListeners(listeners);
    },

    loadMessages(chat) {
      state.chat = chat;
      state.pendingWritePreview = undefined;
      notifyListeners(listeners);
    },

    subscribe(listener) {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },

    async sendUserMessage(content, taskId) {
      // 乐观更新前先截取历史，避免当前消息在 history 和 content 中重复出现
      const turns = hooks.contextTurns ?? 10;
      const maxMessages = turns * 2; // 每轮 = user + assistant
      const history = state.chat.messages.slice(-maxMessages);
      // 乐观更新：写入用户消息到聊天状态
      state.chat = reduceChatEvent(state.chat, { event: "user_message", content });
      notifyListeners(listeners);
      try {
        const event = taskId === undefined
          ? { event: "user_message" as const, content, messages: history }
          : { event: "user_message" as const, taskId, content, messages: history };
        sendPluginEvent(socket, event);
      } catch (error) {
        // 发送失败时回退：记录错误到聊天状态，让用户看到失败反馈
        state.chat = reduceChatEvent(state.chat, {
          event: "error",
          error: createKnoMateError("WEBSOCKET_DISCONNECTED", String(error))
        });
        notifyListeners(listeners);
        throw error;
      }
    },

    async sendToolResult(result) {
      sendPluginEvent(socket, { event: "tool_result", ...result });
    },

    async sendWriteDecision(decision) {
      if (hooks.sendWriteDecision) {
        await hooks.sendWriteDecision(decision);
        return;
      }
      sendPluginEvent(socket, { event: "write_decision", ...decision });
    },

    async acceptWritePreview(taskId) {
      const preview = state.pendingWritePreview;
      if (!preview) {
        state.chat = reduceChatEvent(state.chat, {
          event: "error",
          error: createKnoMateError("WRITE_PREVIEW_REQUIRED", "没有待确认的写回预览")
        });
        notifyListeners(listeners);
        return;
      }
      const result = await hooks.handleWriteDecision?.({ accepted: true, preview: preview.preview });
      if (result && !result.ok) {
        state.chat = reduceChatEvent(state.chat, { event: "error", error: result.error });
        notifyListeners(listeners);
        return;
      }
      state.pendingWritePreview = undefined;
      await controller.sendWriteDecision({ taskId, accepted: true, proposalId: preview.preview.proposalId });
      state.chat = reduceChatEvent(state.chat, { event: "task_status", status: "completed" });
      notifyListeners(listeners);
    },

    async rejectWritePreview(taskId) {
      state.pendingWritePreview = undefined;
      await controller.sendWriteDecision({ taskId, accepted: false });
      state.chat = reduceChatEvent(state.chat, { event: "task_status", status: "cancelled" });
      notifyListeners(listeners);
    },

    async receive(event) {
      const validation = validateEventEnvelope(event);
      if (!validation.ok) {
        state.chat = reduceChatEvent(state.chat, { event: "error", error: validation.error });
        notifyListeners(listeners);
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
        await dispatchToolCall(event, state, hooks, controller);
      } else if (event.event === "write_preview") {
        state.pendingWritePreview = {
          taskId: String(event.taskId),
          preview: event.preview as WritePreviewPayload
        };
        state.chat = reduceChatEvent(state.chat, { event: "task_status", status: "waiting_write_confirm" });
      } else if (event.event !== "heartbeat") {
        state.chat = reduceChatEvent(state.chat, {
          event: "error",
          error: createKnoMateError("INVALID_EVENT", `Unhandled backend event: ${String(event.event)}`)
        });
      }
      notifyListeners(listeners);
    }
  };

  return controller;
}

function notifyListeners(listeners: Set<() => void>): void {
  for (const listener of listeners) {
    listener();
  }
}

function createSocket(url: string, hooks: KnoMateClientHooks): KnoMateSocketLike {
  if (hooks.createSocket) {
    return hooks.createSocket(url);
  }
  return new WebSocket(url);
}

function sendPluginEvent(socket: KnoMateSocketLike | undefined, event: PluginEvent): void {
  if (!socket) {
    throw createKnoMateError("WEBSOCKET_DISCONNECTED", "WebSocket is not connected");
  }
  socket.send(JSON.stringify(event));
}

async function dispatchToolCall(
  event: Record<string, unknown>,
  state: KnoMateClientState,
  hooks: KnoMateClientHooks,
  controller: KnoMateClientController
): Promise<void> {
  if (!hooks.executeTool) {
    state.chat = reduceChatEvent(state.chat, {
      event: "error",
      error: createKnoMateError("WEBSOCKET_DISCONNECTED", "tool_call received before plugin tool executor is configured")
    });
    return;
  }

  const result = await hooks.executeTool({
    taskId: String(event.taskId),
    callId: String(event.callId),
    tool: String(event.tool),
    arguments: isRecord(event.arguments) ? event.arguments : {}
  });

  if (hooks.sendToolResult) {
    await hooks.sendToolResult(result);
    return;
  }

  await controller.sendToolResult(result);
}

function readSocketMessage(event: unknown) {
  const data = typeof event === "object" && event !== null && "data" in event
    ? (event as { data?: unknown }).data
    : event;
  if (typeof data !== "string") {
    return { ok: false as const, error: createKnoMateError("INVALID_JSON", "WebSocket message data must be a string") };
  }
  try {
    return { ok: true as const, value: JSON.parse(data) as Record<string, unknown> };
  } catch (error) {
    return { ok: false as const, error: createKnoMateError("INVALID_JSON", "WebSocket message is not valid JSON", String(error)) };
  }
}

