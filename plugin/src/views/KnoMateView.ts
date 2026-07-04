/**
 * 文件功能：定义 KnoMate 侧边栏 Obsidian ItemView。
 * 边界说明：视图只展示聊天、状态和写回确认入口，不直接执行 Agent Runtime。
 */

import { ItemView, MarkdownRenderer, WorkspaceLeaf } from "obsidian";
import { KNOMATE_VIEW_TYPE } from "../pluginRegistration";
import { createKnoMateViewModel, type KnoMateViewActions } from "./KnoMateViewModel";
import type KnoMatePlugin from "../main";

/**
 * KnoMate 侧边栏视图，通过 ItemView + MarkdownRenderer 渲染聊天状态和写回确认入口。
 */
export class KnoMateView extends ItemView {
  private readonly model;
  private unsubscribe: (() => void) | undefined;
  private plugin: KnoMatePlugin | undefined;

  constructor(leaf: WorkspaceLeaf, private readonly actions: KnoMateViewActions = {}) {
    super(leaf);
    this.model = createKnoMateViewModel(actions);
  }

  setPlugin(plugin: KnoMatePlugin): void {
    this.plugin = plugin;
  }

  getViewType(): string {
    return KNOMATE_VIEW_TYPE;
  }

  getDisplayText(): string {
    return "KnoMate";
  }

  async onOpen(): Promise<void> {
    this.unsubscribe = this.actions.subscribe?.(() => {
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

    const status = header.createSpan({ cls: "knomate-status" });
    status.setText(this.model.chat.status);
    if (this.model.chat.status !== "idle" && this.model.chat.status !== "completed") {
      status.addClass("is-active");
    }

    // ─── 会话标签栏 ───
    const sessionBar = container.createDiv({ cls: "knomate-session-bar" });
    for (const session of this.model.sessions) {
      const tab = sessionBar.createEl("button", {
        text: session.title,
        cls: `knomate-session-tab${session.id === this.model.activeSessionId ? " is-active" : ""}`
      });
      tab.addEventListener("click", () => {
        this.model.switchSession(session.id);
        this.render();
      });
      // 右键删除（保留至少一个）
      tab.addEventListener("contextmenu", (e) => {
        e.preventDefault();
        if (this.model.sessions.length <= 1) {
          return;
        }
        this.model.deleteSession(session.id);
        this.render();
      });
    }
    const newBtn = sessionBar.createEl("button", { text: "+", cls: "knomate-session-new-btn" });
    newBtn.addEventListener("click", () => {
      this.model.createSession();
      this.render();
    });

    const clearBtn = header.createEl("button", { text: "Clear", cls: "knomate-clear-btn" });
    clearBtn.addEventListener("click", () => {
      this.model.clearChat();
      this.render();
    });

    const messages = container.createDiv({ cls: "knomate-messages" });
    this.renderMessages(messages);
    this.scrollToBottom(messages);

    this.renderWritePreview(container.createDiv({ cls: "knomate-write-preview" }));
    this.renderComposer(container.createDiv({ cls: "knomate-composer" }));
  }

  private async renderMessages(messages: HTMLElement): Promise<void> {
    if (this.model.chat.messages.length === 0 && !this.model.chat.streamingContent && this.model.chat.status === "idle") {
      messages.createDiv({ cls: "knomate-empty", text: "Ask KnoMate to search, organize, or write back your notes." });
      return;
    }

    for (const message of this.model.chat.messages) {
      const wrapper = messages.createDiv({ cls: `knomate-message knomate-message-${message.role}` });
      if (message.role === "assistant") {
        await this.renderMarkdown(wrapper, message.content);
        this.addCopyButton(wrapper, message.content);
      } else {
        wrapper.createDiv({ cls: "knomate-message-text", text: message.content });
      }
    }

    if (this.model.chat.streamingContent) {
      const streamWrapper = messages.createDiv({ cls: "knomate-message knomate-message-assistant is-streaming" });
      await this.renderMarkdown(streamWrapper, this.model.chat.streamingContent);
      const loader = messages.createDiv({ cls: "knomate-loading" });
      loader.createSpan({ cls: "knomate-loading-dot" });
      loader.createSpan({ cls: "knomate-loading-dot" });
      loader.createSpan({ cls: "knomate-loading-dot" });
    }

    if (this.model.chat.status === "calling_model" && !this.model.chat.streamingContent) {
      const loader = messages.createDiv({ cls: "knomate-loading" });
      loader.createSpan({ cls: "knomate-loading-dot" });
      loader.createSpan({ cls: "knomate-loading-dot" });
      loader.createSpan({ cls: "knomate-loading-dot" });
    }

    if (this.model.chat.lastError) {
      messages.createDiv({ cls: "knomate-error", text: this.model.chat.lastError.message });
    }
  }

  private async renderMarkdown(container: HTMLElement, content: string): Promise<void> {
    if (!this.plugin) {
      container.createDiv({ text: content });
      return;
    }
    const contentBlock = container.createDiv({ cls: "knomate-message-content" });
    await MarkdownRenderer.render(this.plugin.app, content, contentBlock, "", this.plugin);
  }

  private addCopyButton(container: HTMLElement, content: string): void {
    const button = container.createEl("button", { cls: "knomate-copy-btn", text: "Copy" });
    button.addEventListener("click", async () => {
      await navigator.clipboard.writeText(content);
      button.setText("Copied!");
      setTimeout(() => button.setText("Copy"), 2000);
    });
  }

  private scrollToBottom(container: HTMLElement): void {
    requestAnimationFrame(() => {
      container.scrollTop = container.scrollHeight;
    });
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
      if (!content.trim()) {
        return;
      }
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
    this.render();
  }
}
