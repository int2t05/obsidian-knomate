/**
 * 文件功能：定义聊天历史持久化端口与实现。
 * 边界说明：持久化写入 Obsidian 插件 data，不写入普通 Vault 笔记。
 */

import type { ChatMessage } from "./chatState";

export type MessageHistoryStorage = {
  read(sessionId: string): Promise<ChatMessage[]>;
  write(sessionId: string, messages: ChatMessage[]): Promise<void>;
  /** 写入会话元数据（标题等），存储键独立于消息 */
  writeMeta(key: string, meta: Record<string, unknown>): Promise<void>;
  /** 读取会话元数据 */
  readMeta(key: string): Promise<Record<string, unknown>>;
  /** 删除指定会话的消息 */
  deleteMessages(sessionId: string): Promise<void>;
};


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
    },
    async writeMeta(key, meta) {
      const data = await load();
      await save({ ...data, [key]: meta });
    },
    async readMeta(key) {
      const data = await load();
      const value = data[key];
      return typeof value === "object" && value !== null ? value as Record<string, unknown> : {};
    },
    async deleteMessages(sessionId) {
      const data = await load();
      const all = await readAll();
      delete all[sessionId];
      await save({ ...data, "knomate-sessions": all });
    }
  };
}

/**
 * 创建进程内历史存储，用于开发和测试。
 */
export function createMemoryMessageHistoryStore(): MessageHistoryStorage {
  const sessions = new Map<string, ChatMessage[]>();
  const metaStore = new Map<string, Record<string, unknown>>();
  return {
    async read(sessionId) {
      return [...(sessions.get(sessionId) ?? [])];
    },
    async write(sessionId, messages) {
      sessions.set(sessionId, [...messages]);
    },
    async writeMeta(key, meta) {
      metaStore.set(key, { ...meta });
    },
    async readMeta(key) {
      return { ...(metaStore.get(key) ?? {}) };
    },
    async deleteMessages(sessionId) {
      sessions.delete(sessionId);
    }
  };
}
