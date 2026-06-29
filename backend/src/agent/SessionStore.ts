/**
 * 文件功能：维护后端运行期 Agent 会话状态。
 * 边界说明：这里只保存运行态，长期持久化以后由插件 data 负责。
 */

import type { ChatMessage } from "../providers/Provider";

export type AgentSession = {
  sessionId: string;
  messages: ChatMessage[];
};

export class SessionStore {
  private readonly sessions = new Map<string, AgentSession>();

  /**
   * 读取或创建会话。
   * @param sessionId 会话标识
   * @returns 运行期会话对象
   */
  getOrCreate(sessionId: string): AgentSession {
    const existing = this.sessions.get(sessionId);
    if (existing) {
      return existing;
    }
    const session = { sessionId, messages: [] };
    this.sessions.set(sessionId, session);
    return session;
  }
}
