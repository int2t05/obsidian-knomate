/**
 * 文件功能：定义聊天历史持久化端口。
 * 边界说明：真实持久化应写入 Obsidian 插件 data，不写入普通 Vault 笔记。
 */

import type { ChatMessage } from "./chatState";

export type MessageHistoryStorage = {
  read(sessionId: string): Promise<ChatMessage[]>;
  write(sessionId: string, messages: ChatMessage[]): Promise<void>;
};

/**
 * 创建内存历史存储，用于骨架阶段和测试。
 * @returns 可保存会话消息的存储端口
 */
export function createMemoryMessageHistoryStore(): MessageHistoryStorage {
  // TODO: 用 Obsidian 插件 data API 持久化会话历史，并在重连后恢复当前会话上下文。
  const sessions = new Map<string, ChatMessage[]>();
  return {
    async read(sessionId) {
      return [...(sessions.get(sessionId) ?? [])];
    },
    async write(sessionId, messages) {
      sessions.set(sessionId, [...messages]);
    }
  };
}
