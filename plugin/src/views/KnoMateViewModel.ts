/**
 * 文件功能：维护 KnoMate 侧边栏视图的状态和提交行为。
 * 边界说明：模型层不依赖 Obsidian DOM；聊天状态委托给 KnoMateClient 作为单一真相源。
 */

import type { WritePreviewPayload } from "@knomate/shared";
import type { ChatState } from "../chat/chatState";
import type { SessionManager, SessionMeta } from "../chat/sessionManager";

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
  clearChat?(): void;
  subscribe?(listener: () => void): () => void;
  getSessions?(): SessionManager | undefined;
  createSession?(): string | undefined;
  switchSession?(id: string): void;
  deleteSession?(id: string): void;
};

export type KnoMateViewModel = {
  get chat(): ChatState;
  get title(): string;
  get pendingWritePreview(): PendingWritePreviewView | undefined;
  get sessions(): SessionMeta[];
  get activeSessionId(): string;
  submitMessage(content: string): Promise<void>;
  acceptWritePreview(taskId: string): Promise<void>;
  rejectWritePreview(taskId: string): Promise<void>;
  clearChat(): void;
  createSession(): void;
  switchSession(id: string): void;
  deleteSession(id: string): void;
};

export function createKnoMateViewModel(actions: KnoMateViewActions = {}): KnoMateViewModel {
  return {
    title: "KnoMate",
    get chat() {
      return actions.getChatState?.() ?? { messages: [], streamingContent: "", status: "idle" as const };
    },
    get pendingWritePreview() {
      return actions.getPendingWritePreview?.();
    },
    get sessions() {
      return actions.getSessions?.()?.list() ?? [];
    },
    get activeSessionId() {
      return actions.getSessions?.()?.activeId ?? "default";
    },
    async submitMessage(content) {
      const trimmed = content.trim();
      if (!trimmed) {
        return;
      }
      try {
        await actions.sendUserMessage?.(trimmed);
      } catch (error) {
        console.error("[knomate] sendUserMessage failed:", error);
      }
    },
    async acceptWritePreview(taskId) {
      await actions.acceptWritePreview?.(taskId);
    },
    async rejectWritePreview(taskId) {
      await actions.rejectWritePreview?.(taskId);
    },
    clearChat() {
      actions.clearChat?.();
    },
    createSession() {
      actions.createSession?.();
    },
    switchSession(id) {
      actions.switchSession?.(id);
    },
    deleteSession(id) {
      actions.deleteSession?.(id);
    }
  };
}
