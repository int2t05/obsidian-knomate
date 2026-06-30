/**
 * 文件功能：维护 KnoMate 侧边栏视图的纯状态和提交行为。
 * 边界说明：模型层不依赖 Obsidian DOM，也不直接连接后端。
 */

import { createKnoMateError, type KnoMateError, type KnoMateErrorCode, type WritePreviewPayload } from "@knomate/shared";
import { createChatState, reduceChatEvent, type ChatState } from "../chat/chatState";

export type PendingWritePreviewView = {
  taskId: string;
  preview: WritePreviewPayload;
};

export type KnoMateViewActions = {
  sendUserMessage?(content: string): Promise<void> | void;
  getChatState?(): ChatState;
  getPendingWritePreview?(): PendingWritePreviewView | undefined;
  acceptWritePreview?(taskId: string): Promise<void> | void;
  rejectWritePreview?(taskId: string): Promise<void> | void;
  subscribe?(listener: () => void): () => void;
};

export type KnoMateViewModel = {
  chat: ChatState;
  title: string;
  pendingWritePreview: PendingWritePreviewView | undefined;
  submitMessage(content: string): Promise<void>;
  acceptWritePreview(taskId: string): Promise<void>;
  rejectWritePreview(taskId: string): Promise<void>;
};

/**
 * 创建侧边栏视图模型。
 * @param actions UI 外部注入的发送行为
 * @returns 初始视图状态
 */
export function createKnoMateViewModel(actions: KnoMateViewActions = {}): KnoMateViewModel {
  return {
    title: "KnoMate",
    chat: createChatState(),
    get pendingWritePreview() {
      return actions.getPendingWritePreview?.();
    },
    async submitMessage(content) {
      const trimmed = content.trim();
      if (!trimmed) {
        return;
      }
      this.chat = reduceChatEvent(this.chat, { event: "user_message", content: trimmed });
      try {
        await actions.sendUserMessage?.(trimmed);
        this.chat = actions.getChatState?.() ?? this.chat;
      } catch (error) {
        this.chat = reduceChatEvent(this.chat, { event: "error", error: toKnoMateError(error) });
      }
    },
    async acceptWritePreview(taskId) {
      await actions.acceptWritePreview?.(taskId);
      this.chat = actions.getChatState?.() ?? this.chat;
    },
    async rejectWritePreview(taskId) {
      await actions.rejectWritePreview?.(taskId);
      this.chat = actions.getChatState?.() ?? this.chat;
    }
  };
}

function toKnoMateError(error: unknown): KnoMateError {
  if (isKnoMateError(error)) {
    return error;
  }
  const message = error instanceof Error ? error.message : String(error);
  return createKnoMateError("WEBSOCKET_DISCONNECTED", message);
}

function isKnoMateError(error: unknown): error is KnoMateError {
  if (typeof error !== "object" || error === null) {
    return false;
  }
  const candidate = error as { code?: unknown; message?: unknown };
  return typeof candidate.code === "string" && typeof candidate.message === "string" && isKnoMateErrorCode(candidate.code);
}

function isKnoMateErrorCode(code: string): code is KnoMateErrorCode {
  return [
    "INVALID_EVENT",
    "INVALID_JSON",
    "INVALID_TOOL_ARGUMENTS",
    "UNKNOWN_TOOL",
    "MODEL_CONFIG_MISSING",
    "MODEL_REQUEST_FAILED",
    "MODEL_TIMEOUT",
    "EMBEDDING_REQUEST_FAILED",
    "WEBSOCKET_DISCONNECTED",
    "WRITE_REJECTED",
    "WRITE_PREVIEW_REQUIRED",
    "WRITE_FAILED",
    "TOOL_LOOP_LIMIT_EXCEEDED",
    "WEB_SEARCH_DISABLED",
    "WEB_SEARCH_REQUEST_FAILED",
    "PLUGIN_TOOL_TIMEOUT",
    "INDEX_NOT_READY",
    "NOTE_NOT_FOUND",
    "NO_ACTIVE_NOTE",
    "VAULT_WRITE_FAILED"
  ].includes(code);
}
