/**
 * 文件功能：维护 KnoMate 侧边栏视图的状态和提交行为。
 * 边界说明：模型层不依赖 Obsidian DOM；聊天状态委托给 KnoMateClient 作为单一真相源。
 */

import type { WritePreviewPayload } from "@knomate/shared";
import type { ChatState } from "../chat/chatState";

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
};

export type KnoMateViewModel = {
  get chat(): ChatState;
  get title(): string;
  get pendingWritePreview(): PendingWritePreviewView | undefined;
  submitMessage(content: string): Promise<void>;
  acceptWritePreview(taskId: string): Promise<void>;
  rejectWritePreview(taskId: string): Promise<void>;
  clearChat(): void;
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
    async submitMessage(content) {
      const trimmed = content.trim();
      if (!trimmed) {
        return;
      }
      try {
        await actions.sendUserMessage?.(trimmed);
      } catch (error) {
        // 发送失败时通过订阅机制反映到 UI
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
    }
  };
}
