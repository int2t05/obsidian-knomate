/**
 * 文件功能：Obsidian 插件入口，注册视图、设置页和命令。
 * 边界说明：入口只协调生命周期，不承载 Agent Runtime 或 Vault 写回逻辑。
 */

import { Plugin } from "obsidian";
import { registerKnoMatePluginFeatures, type RegisterablePlugin } from "./pluginRegistration";
import { createDefaultKnoMateSettings, mergeKnoMateSettings, type KnoMateSettings } from "./settings/KnoMateSettings";
import { createSettingGroups } from "./settings/KnoMateSettingTab";
import { KnoMateView } from "./views/KnoMateView";

export default class KnoMatePlugin extends Plugin {
  declare settings: KnoMateSettings;

  /**
   * 加载插件并注册 MVP 入口。
   */
  async onload(): Promise<void> {
    const saved = (await this.loadData()) as Partial<KnoMateSettings> | null;
    this.settings = mergeKnoMateSettings(createDefaultKnoMateSettings(), saved ?? {});
    registerKnoMatePluginFeatures(this as unknown as RegisterablePlugin, {
      createView: () => (leaf: unknown) => new KnoMateView(leaf as never),
      createSettingTab: () => ({ groups: createSettingGroups(this.settings) }),
      openChat: () => this.activateView(),
      rebuildIndex: () => undefined,
      showIndexStatus: () => undefined
    });
  }

  /**
   * 卸载插件时释放后续手动管理的资源。
   */
  onunload(): void {
    // TODO: 后端子进程接入真实启动后，在这里关闭 WebSocket 并停止该进程。
  }

  private async activateView(): Promise<void> {
    const leaf = this.app.workspace.getRightLeaf(false);
    await leaf?.setViewState({ type: "knomate-view", active: true });
    if (leaf) {
      this.app.workspace.revealLeaf(leaf);
    }
  }
}
