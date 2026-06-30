/**
 * 文件功能：Obsidian 插件入口，注册视图、设置页、命令和运行期资源。
 * 边界说明：入口只协调生命周期，Vault 访问和 WebSocket 连接由运行期适配器承载。
 */

import { Plugin, TFile } from "obsidian";
import { createKnoMateRuntime, type KnoMateRuntime } from "./KnoMateRuntime";
import { registerKnoMatePluginFeatures, type RegisterablePlugin } from "./pluginRegistration";
import { createDefaultKnoMateSettings, mergeKnoMateSettings, type KnoMateSettings } from "./settings/KnoMateSettings";
import { KnoMateSettingTab } from "./settings/KnoMateSettingTab";
import { KnoMateView } from "./views/KnoMateView";

export default class KnoMatePlugin extends Plugin {
  declare settings: KnoMateSettings;
  private runtime: KnoMateRuntime | undefined;

  /**
   * 加载插件并注册 MVP 入口。
   */
  async onload(): Promise<void> {
    const saved = (await this.loadData()) as Partial<KnoMateSettings> | null;
    this.settings = mergeKnoMateSettings(createDefaultKnoMateSettings(), saved ?? {});
    this.runtime = createKnoMateRuntime(this.app, this.settings);

    registerKnoMatePluginFeatures(this as unknown as RegisterablePlugin, {
      createView: () => (leaf: unknown) =>
        new KnoMateView(leaf as never, {
          sendUserMessage: (content) => this.runtime?.client.sendUserMessage(content),
          getChatState: () => this.runtime?.client.state.chat ?? this.runtimeUnavailableChatState(),
          getPendingWritePreview: () => this.runtime?.client.state.pendingWritePreview,
          acceptWritePreview: (taskId) => this.runtime?.client.acceptWritePreview(taskId),
          rejectWritePreview: (taskId) => this.runtime?.client.rejectWritePreview(taskId),
          subscribe: (listener) => this.runtime?.client.subscribe(listener) ?? (() => undefined)
        }),
      createSettingTab: () => new KnoMateSettingTab(this.app, this),
      openChat: () => this.activateView(),
      rebuildIndex: () => this.runtime?.rebuildIndex(),
      showIndexStatus: () => this.runtime?.showIndexStatus()
    });

    this.runtime.backend.start();
    void this.runtime.rebuildIndex();
    this.registerVaultListeners();
  }

  /**
   * 卸载插件时释放运行期资源。
   */
  onunload(): void {
    this.runtime?.close();
    this.runtime = undefined;
  }

  /**
   * 保存设置并按最新后端配置重建运行期连接。
   */
  async saveSettings(): Promise<void> {
    await this.saveData(this.settings);
    this.runtime?.close();
    this.runtime = createKnoMateRuntime(this.app, this.settings);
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
