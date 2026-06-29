/**
 * 文件功能：定义 KnoMate 侧边栏视图骨架。
 * 边界说明：真实 UI 后续接入 Obsidian ItemView，当前保持可测试的轻量结构。
 */

import { createChatState, type ChatState } from "../chat/chatState";

export type KnoMateViewModel = {
  chat: ChatState;
  title: string;
};

/**
 * 创建侧边栏视图模型。
 * @returns 初始视图状态
 */
export function createKnoMateViewModel(): KnoMateViewModel {
  // TODO: 接入 Obsidian ItemView、输入框、状态栏和写回确认控件。
  return {
    title: "KnoMate",
    chat: createChatState()
  };
}
