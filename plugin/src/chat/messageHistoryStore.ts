/**
 * 文件功能：定义聊天历史持久化端口与实现。
 * 边界说明：持久化写入 Obsidian 插件 data，不写入普通 Vault 笔记。
 * 参考 obsidian-bmo-chatbot 的 messageHistory JSON 持久化模式。
 */

import type { ChatMessage } from "./chatState";

export type MessageHistoryStorage = {
  read(sessionId: string): Promise<ChatMessage[]>;
  write(sessionId: string, messages: ChatMessage[]): Promise<void>;
};

/** 默认会话 ID */
const DEFAULT_SESSION = "default";

/**
 * 创建 Obsidian data 持久化存储。
 * @param load 读取全部插件 data 的函数
 * @param save 写入全部插件 data 的函数
 */
export function createPersistentMessageHistoryStore(
  load: () => Promise<Record<string, unknown>>,
  save: (data: Record<string, unknown>) => Promise<void>
): MessageHistoryStorage {
  async function readAll(): Promise<Record<string, ChatMessage[]>> {
    const data = await load();
    const sessions = data["knomate-sessions"];
    if (typeof sessions === "object" && sessions !== null) {
      return sessions as Record<string, ChatMessage[]>;
    }
    return {};
  }

  return {
    async read(sessionId) {
      const all = await readAll();
      const messages = all[sessionId];
      return Array.isArray(messages) ? messages : [];
    },
    async write(sessionId, messages) {
      const data = await load();
      const all = await readAll();
      all[sessionId] = messages;
      await save({ ...data, "knomate-sessions": all });
    }
  };
}

/**
 * 创建进程内历史存储，用于开发和测试。
 */
export function createMemoryMessageHistoryStore(): MessageHistoryStorage {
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
