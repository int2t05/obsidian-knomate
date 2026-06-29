/**
 * 文件功能：Obsidian 插件入口骨架。
 * 边界说明：入口只注册生命周期和模块，不在这里承载 Agent Runtime 复杂度。
 */

import { Plugin } from "obsidian";
import { createDefaultKnoMateSettings, mergeKnoMateSettings, type KnoMateSettings } from "./settings/KnoMateSettings";

export default class KnoMatePlugin extends Plugin {
  declare settings: KnoMateSettings;

  /**
   * 加载插件并初始化设置。
   * @returns 无返回值
   */
  async onload(): Promise<void> {
    const saved = (await this.loadData()) as Partial<KnoMateSettings> | null;
    this.settings = mergeKnoMateSettings(createDefaultKnoMateSettings(), saved ?? {});
    // TODO: 注册侧边栏 view、设置页、索引命令和后端进程生命周期。
  }

  /**
   * 卸载插件时释放本地资源。
   * @returns 无返回值
   */
  onunload(): void {
    // TODO: 关闭 WebSocket 并停止由插件启动的后端子进程。
  }
}
