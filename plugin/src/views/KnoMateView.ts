/**
 * 文件功能：定义 KnoMate 侧边栏 Obsidian ItemView。
 * 边界说明：视图只展示聊天、状态和写回确认入口，不直接执行 Agent Runtime。
 */

import { ItemView, MarkdownRenderer, WorkspaceLeaf } from "obsidian";
import { KNOMATE_VIEW_TYPE } from "../pluginRegistration";
import { createKnoMateViewModel, type KnoMateViewActions } from "./KnoMateViewModel";

/**
 * KnoMate 侧边栏视图，通过 ItemView + MarkdownRenderer 渲染聊天状态和写回确认入口。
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
      await this.renderMarkdown(wrapper, message.content);
      if (message.role === "assistant") {
        this.addCopyButton(wrapper, message.content);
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
    const contentBlock = container.createDiv({ cls: "knomate-message-content" });
    await MarkdownRenderer.render(this.app, normalizeLineBreaks(content), contentBlock, "", this);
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

// ─── Markdown 换行归一化 ───

/** 判定某行是否为 Markdown 结构标记（列表、标题、引用、代码块、表格、分隔线） */
function isStructuralLine(line: string): boolean {
  const trimmed = line.trimStart();
  return (
    trimmed.startsWith("- ") ||
    trimmed.startsWith("* ") ||
    trimmed.startsWith("+ ") ||
    /^\d+\.\s/.test(trimmed) ||
    trimmed.startsWith("#") ||
    trimmed.startsWith(">") ||
    trimmed.startsWith("|") ||
    trimmed.startsWith("---") ||
    trimmed.startsWith("***") ||
    trimmed.startsWith("```")
  );
}

/**
 * 将 AI 输出的单 \n 转为 CommonMark 可见换行。
 * 规则：
 * - 空行（\n\n）→ 保持，作为段落分隔
 * - 结构行（列表/标题/引用/代码块/表格）→ 保持，不修改
 * - 其他连续非空行 → 行尾加两个空格（硬换行 <br>），单 \n 变成 "  \n"
 * - 代码块（``` 包裹）内部 → 原样保持
 */
function normalizeLineBreaks(content: string): string {
  const lines = content.split("\n");
  const result: string[] = [];
  let inCodeBlock = false;

  for (const line of lines) {
    const trimmed = line.trimStart();

    // 代码块边界：反转标志，不修改
    if (trimmed.startsWith("```")) {
      inCodeBlock = !inCodeBlock;
      result.push(line);
      continue;
    }

    // 代码块内部保持原样
    if (inCodeBlock) {
      result.push(line);
      continue;
    }

    // 当前行是空行 → 段落分隔，不修改
    if (line.trim() === "") {
      result.push(line);
      continue;
    }

    // 当前行是结构标记 → 不修改
    if (isStructuralLine(line)) {
      result.push(line);
      continue;
    }

    // 普通文本行：若上一行也是普通文本（非空、非结构），在上一行末尾追加硬换行标记
    const lastIdx = result.length - 1;
    if (lastIdx >= 0) {
      const last = result[lastIdx]!;
      if (last.trim() !== "" && !isStructuralLine(last)) {
        result[lastIdx] = last + "  ";
      }
    }
    result.push(line);
  }

  return result.join("\n");
}
