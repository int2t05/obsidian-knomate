/**
 * 文件功能：定义 KnoMate 侧边栏视图模型和 Obsidian ItemView。
 * 边界说明：视图只展示聊天、状态和写回确认入口，不直接执行 Agent Runtime。
 */

import { ItemView, WorkspaceLeaf } from "obsidian";
import { createChatState, type ChatState } from "../chat/chatState";
import { KNOMATE_VIEW_TYPE } from "../pluginRegistration";

export type KnoMateViewModel = {
  chat: ChatState;
  title: string;
};

/**
 * 创建侧边栏视图模型。
 * @returns 初始视图状态
 */
export function createKnoMateViewModel(): KnoMateViewModel {
  return {
    title: "KnoMate",
    chat: createChatState()
  };
}

export class KnoMateView extends ItemView {
  private readonly model = createKnoMateViewModel();

  constructor(leaf: WorkspaceLeaf) {
    super(leaf);
  }

  getViewType(): string {
    return KNOMATE_VIEW_TYPE;
  }

  getDisplayText(): string {
    return "KnoMate";
  }

  async onOpen(): Promise<void> {
    this.render();
  }

  private render(): void {
    // TODO: 将输入框接入 KnoMateClient 真实 WebSocket 发送，并把 message/delta/write_preview 状态渲染为可确认 UI。
    const container = this.containerEl.children[1] ?? this.containerEl;
    container.empty();
    container.addClass("knomate-root");

    const header = container.createDiv({ cls: "knomate-header" });
    header.createEl("h2", { text: this.model.title });
    header.createSpan({ cls: "knomate-status", text: this.model.chat.status });

    const messages = container.createDiv({ cls: "knomate-messages" });
    if (this.model.chat.messages.length === 0) {
      messages.createDiv({ cls: "knomate-empty", text: "Ask KnoMate to search, organize, or write back your notes." });
    }

    const composer = container.createDiv({ cls: "knomate-composer" });
    composer.createEl("textarea", {
      cls: "knomate-input",
      attr: { placeholder: "Ask about your vault..." }
    });
    composer.createEl("button", { text: "Send", cls: "mod-cta" });
  }
}
