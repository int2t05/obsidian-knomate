/**
 * 文件功能：定义 KnoMate 侧边栏 Obsidian ItemView。
 * 边界说明：视图只展示聊天、状态和写回确认入口，不直接执行 Agent Runtime。
 */

import { ItemView, WorkspaceLeaf } from "obsidian";
import { KNOMATE_VIEW_TYPE } from "../pluginRegistration";
import { createKnoMateViewModel, type KnoMateViewActions } from "./KnoMateViewModel";

/**
 * KnoMate 侧边栏视图，负责把模型状态渲染为 Obsidian DOM。
 */
export class KnoMateView extends ItemView {
  private readonly model;
  private unsubscribe: (() => void) | undefined;

  constructor(leaf: WorkspaceLeaf, private readonly actions: KnoMateViewActions = {}) {
    super(leaf);
    this.model = createKnoMateViewModel(actions);
  }

  getViewType(): string {
    return KNOMATE_VIEW_TYPE;
  }

  getDisplayText(): string {
    return "KnoMate";
  }

  async onOpen(): Promise<void> {
    this.unsubscribe = this.actions.subscribe?.(() => {
      this.model.chat = this.actions.getChatState?.() ?? this.model.chat;
      this.render();
    });
    this.render();
  }

  async onClose(): Promise<void> {
    this.unsubscribe?.();
    this.unsubscribe = undefined;
  }

  private render(): void {
    const container = this.containerEl.children[1] ?? this.containerEl;
    container.empty();
    container.addClass("knomate-root");

    const header = container.createDiv({ cls: "knomate-header" });
    header.createEl("h2", { text: this.model.title });
    header.createSpan({ cls: "knomate-status", text: this.model.chat.status });

    this.renderMessages(container.createDiv({ cls: "knomate-messages" }));
    this.renderWritePreview(container.createDiv({ cls: "knomate-write-preview" }));
    this.renderComposer(container.createDiv({ cls: "knomate-composer" }));
  }

  private renderMessages(messages: HTMLElement): void {
    if (this.model.chat.messages.length === 0 && !this.model.chat.streamingContent) {
      messages.createDiv({ cls: "knomate-empty", text: "Ask KnoMate to search, organize, or write back your notes." });
      return;
    }

    for (const message of this.model.chat.messages) {
      messages.createDiv({ cls: `knomate-message knomate-message-${message.role}`, text: message.content });
    }
    if (this.model.chat.streamingContent) {
      messages.createDiv({ cls: "knomate-message knomate-message-assistant is-streaming", text: this.model.chat.streamingContent });
    }
    if (this.model.chat.lastError) {
      messages.createDiv({ cls: "knomate-error", text: this.model.chat.lastError.message });
    }
  }

  private renderWritePreview(container: HTMLElement): void {
    const pending = this.model.pendingWritePreview;
    if (!pending) {
      return;
    }
    const { preview } = pending;

    container.createEl("h3", { text: "写回确认" });
    container.createDiv({ cls: "knomate-write-target", text: preview.targetPath });
    container.createDiv({ cls: "knomate-write-summary", text: preview.summary });
    if (preview.diff?.length) {
      const diff = container.createDiv({ cls: "knomate-write-diff" });
      for (const line of preview.diff) {
        diff.createDiv({ cls: `knomate-diff-${line.type}`, text: line.content });
      }
    }

    const actions = container.createDiv({ cls: "knomate-write-actions" });
    const accept = actions.createEl("button", { text: "接受", cls: "mod-cta" });
    const reject = actions.createEl("button", { text: "拒绝" });
    accept.addEventListener("click", () => void this.handleWriteDecision(pending.taskId, true));
    reject.addEventListener("click", () => void this.handleWriteDecision(pending.taskId, false));
  }

  private renderComposer(composer: HTMLElement): void {
    const input = composer.createEl("textarea", {
      cls: "knomate-input",
      attr: { placeholder: "Ask about your vault..." }
    });
    const button = composer.createEl("button", { text: "Send", cls: "mod-cta" });

    const submit = async () => {
      const content = input.value;
      input.value = "";
      await this.model.submitMessage(content);
      this.render();
    };

    button.addEventListener("click", () => void submit());
    input.addEventListener("keydown", (event) => {
      if (event.key === "Enter" && !event.shiftKey) {
        event.preventDefault();
        void submit();
      }
    });
  }

  private async handleWriteDecision(taskId: string, accepted: boolean): Promise<void> {
    if (accepted) {
      await this.model.acceptWritePreview(taskId);
    } else {
      await this.model.rejectWritePreview(taskId);
    }
    this.model.chat = this.actions.getChatState?.() ?? this.model.chat;
    this.render();
  }
}
