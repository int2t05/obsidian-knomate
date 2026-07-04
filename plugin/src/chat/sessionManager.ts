/**
 * 文件功能：管理多会话列表、切换、创建和删除。
 * 边界说明：会话元数据和消息分开存储，均通过 messageHistoryStore 读写。
 */

import type { MessageHistoryStorage } from "./messageHistoryStore";

export type SessionMeta = {
  id: string;
  title: string;
  createdAt: number;
};

export type SessionManager = {
  /** 当前活跃会话 ID */
  readonly activeId: string;
  /** 全部会话元数据列表 */
  list(): SessionMeta[];
  /** 切换到指定会话 */
  switchTo(sessionId: string): void;
  /** 创建新会话 */
  create(title?: string): string;
  /** 删除指定会话 */
  remove(sessionId: string): void;
  /** 重命名会话（自动从首条用户消息提取标题） */
  setTitle(sessionId: string, title: string): void;
};

const DEFAULT_SESSION_ID = "default";
const META_KEY = "knomate-sessions-meta";

/**
 * 创建会话管理器。
 * @param storage 消息历史持久化接口
 * @param onSwitch 切换会话回调（用于重建 UI 和 chatState）
 * @param savedMeta 已持久化的会话元数据
 */
export function createSessionManager(
  storage: MessageHistoryStorage,
  onSwitch: (newSessionId: string) => void,
  savedMeta?: Record<string, SessionMeta>
): SessionManager {
  const metas = new Map<string, SessionMeta>(
    savedMeta
      ? Object.entries(savedMeta).map(([id, meta]) => [id, meta])
      : [[DEFAULT_SESSION_ID, { id: DEFAULT_SESSION_ID, title: "默认会话", createdAt: Date.now() }]]
  );
  // 保证 default 会话始终存在
  if (!metas.has(DEFAULT_SESSION_ID)) {
    metas.set(DEFAULT_SESSION_ID, { id: DEFAULT_SESSION_ID, title: "默认会话", createdAt: Date.now() });
  }

  let activeId = DEFAULT_SESSION_ID;

  async function persist(): Promise<void> {
    const obj: Record<string, SessionMeta> = {};
    for (const [id, meta] of metas) {
      obj[id] = meta;
    }
    await storage.writeMeta(META_KEY, obj);
  }

  return {
    get activeId() {
      return activeId;
    },

    list() {
      return Array.from(metas.values()).sort((a, b) => b.createdAt - a.createdAt);
    },

    switchTo(sessionId) {
      if (!metas.has(sessionId)) {
        return;
      }
      activeId = sessionId;
      onSwitch(sessionId);
    },

    create(title) {
      const id = `session-${Date.now()}`;
      metas.set(id, { id, title: title ?? "新会话", createdAt: Date.now() });
      void persist();
      activeId = id;
      onSwitch(id);
      return id;
    },

    async remove(sessionId) {
      if (!metas.has(sessionId) || metas.size <= 1) {
        return; // 至少保留一个会话
      }
      metas.delete(sessionId);
      // 先删消息再写 meta，避免 persist 覆盖 deleteMessages 的写入
      await storage.deleteMessages(sessionId);
      await persist();
      if (activeId === sessionId) {
        const first = metas.keys().next().value;
        if (first) {
          this.switchTo(first);
        }
      }
    },

    setTitle(sessionId, title) {
      const meta = metas.get(sessionId);
      if (meta) {
        meta.title = title;
        void persist();
      }
    }
  };
}
