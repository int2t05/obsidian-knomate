/**
 * 文件功能：Obsidian 插件入口，注册视图、设置页、命令和运行期资源。
 * 边界说明：入口只协调生命周期，Vault 访问和 WebSocket 连接由运行期适配器承载。
 */

import { Plugin, TFile } from "obsidian";
import { createKnoMateRuntime, type KnoMateRuntime, type KnoMateRuntimeOptions, type IndexSnapshot } from "./KnoMateRuntime";
import { registerKnoMatePluginFeatures, type RegisterablePlugin } from "./pluginRegistration";
import { createDefaultKnoMateSettings, mergeKnoMateSettings, type KnoMateSettings } from "./settings/KnoMateSettings";
import { KnoMateSettingTab } from "./settings/KnoMateSettingTab";
import { KnoMateView } from "./views/KnoMateView";
import { createPersistentMessageHistoryStore } from "./chat/messageHistoryStore";
import type { SessionMeta } from "./chat/sessionManager";

export default class KnoMatePlugin extends Plugin {
  declare settings: KnoMateSettings;
  private runtime: KnoMateRuntime | undefined;

  /**
   * 加载插件并注册 MVP 入口。
   */
  async onload(): Promise<void> {
    const saved = ((await this.loadData()) ?? {}) as Record<string, unknown>;
    this.settings = mergeKnoMateSettings(createDefaultKnoMateSettings(), (saved as Partial<KnoMateSettings>) ?? {});
    this.runtime = createKnoMateRuntime(this.makeRuntimeOptions(saved));

    registerKnoMatePluginFeatures(this as unknown as RegisterablePlugin, {
      createView: () => (leaf: unknown) =>
        new KnoMateView(leaf as never, {
          sendUserMessage: (content) => this.runtime?.client.sendUserMessage(content),
          getChatState: () => this.runtime?.client.state.chat ?? this.runtimeUnavailableChatState(),
          getPendingWritePreview: () => this.runtime?.client.state.pendingWritePreview,
          acceptWritePreview: (taskId) => this.runtime?.client.acceptWritePreview(taskId),
          rejectWritePreview: (taskId) => this.runtime?.client.rejectWritePreview(taskId),
          clearChat: () => this.runtime?.client.clearChat(),
          subscribe: (listener) => this.runtime?.client.subscribe(listener) ?? (() => undefined),
          getSessions: () => this.runtime?.sessions,
          createSession: () => this.runtime?.sessions.create(),
          switchSession: (id) => this.runtime?.sessions.switchTo(id),
          deleteSession: (id) => this.runtime?.sessions.remove(id)
        }),
      createSettingTab: () => new KnoMateSettingTab(this.app, this),
      openChat: () => this.activateView(),
      rebuildIndex: () => this.runtime?.rebuildIndex(),
      showIndexStatus: () => this.runtime?.showIndexStatus()
    });

    void this.runtime.start();
    void this.runtime.rebuildIndex();
    this.registerVaultListeners();
  }

  /**
   * 卸载插件时释放运行期资源并保存索引快照。
   */
  async onunload(): Promise<void> {
    await this.saveIndexSnapshot();
    await this.runtime?.close();
    this.runtime = undefined;
  }

  /**
   * 保存设置并按最新后端配置重建运行期连接。
   */
  async saveSettings(): Promise<void> {
    await this.saveIndexSnapshot();
    const current = (await this.loadData()) as Record<string, unknown> ?? {};
    const sessions = current["knomate-sessions"];
    await this.saveData({ ...this.settings, ...(sessions ? { "knomate-sessions": sessions } : {}) });
    await this.runtime?.close();
    this.runtime = createKnoMateRuntime(this.makeRuntimeOptions(current));
    await this.runtime.start();
  }

  private async saveIndexSnapshot(): Promise<void> {
    if (!this.runtime) {
      return;
    }
    const snapshot = this.runtime.getIndexSnapshot();
    const data = (await this.loadData()) as Record<string, unknown> ?? {};
    await this.saveData({ ...data, "knomate-index-snapshot": snapshot });
  }

  private makeRuntimeOptions(savedData: Record<string, unknown> = {}): KnoMateRuntimeOptions {
    const sessions = savedData["knomate-sessions"];
    const sessionsMeta = savedData["knomate-sessions-meta"];
    const snapshot = savedData["knomate-index-snapshot"];
    const opts: KnoMateRuntimeOptions = {
      app: this.app,
      settings: this.settings,
      messageHistory: createPersistentMessageHistoryStore(
        async () => (await this.loadData()) as Record<string, unknown> ?? {},
        async (data) => { await this.saveData(data); }
      )
    };
    // 加载持久化的会话元数据
    if (typeof sessionsMeta === "object" && sessionsMeta !== null) {
      opts.savedSessionsMeta = sessionsMeta as Record<string, SessionMeta>;
    }
    // 从 default 会话加载初始消息
    if (typeof sessions === "object" && sessions !== null) {
      const msgs = (sessions as Record<string, unknown[]>)["default"];
      if (Array.isArray(msgs)) {
        opts.initialMessages = msgs as Array<{ role: string; content: string }>;
      }
    }
    if (typeof snapshot === "object" && snapshot !== null && "fingerprint" in snapshot) {
      opts.indexSnapshot = snapshot as IndexSnapshot;
    }
    return opts;
  }

  private registerVaultListeners(): void {
    const scheduleRebuild = debounce(() => {
      void this.runtime?.rebuildIndex();
    }, 5000);

    this.registerEvent(this.app.vault.on("create", (file) => {
      if (file instanceof TFile && file.extension === "md") {
        scheduleRebuild();
      }
    }));
    this.registerEvent(this.app.vault.on("modify", (file) => {
      if (file instanceof TFile && file.extension === "md") {
        scheduleRebuild();
      }
    }));
    this.registerEvent(this.app.vault.on("delete", (file) => {
      if (file instanceof TFile && file.extension === "md") {
        scheduleRebuild();
      }
    }));
    this.registerEvent(this.app.vault.on("rename", (_file, oldPath) => {
      if (oldPath.endsWith(".md")) {
        scheduleRebuild();
      }
    }));
  }

  private async activateView(): Promise<void> {
    const leaf = this.app.workspace.getRightLeaf(false);
    await leaf?.setViewState({ type: "knomate-view", active: true });
    if (leaf) {
      this.app.workspace.revealLeaf(leaf);
    }
  }

  private runtimeUnavailableChatState() {
    return {
      messages: [],
      streamingContent: "",
      status: "failed" as const
    };
  }
}

function debounce(fn: () => void, delayMs: number): () => void {
  let timer: ReturnType<typeof setTimeout> | undefined;
  return () => {
    if (timer) {
      clearTimeout(timer);
    }
    timer = setTimeout(fn, delayMs);
  };
}
