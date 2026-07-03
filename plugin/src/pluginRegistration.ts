/**
 * 文件功能：集中注册 KnoMate 插件的 Obsidian 功能入口。
 * 边界说明：这里只描述注册行为，具体 Obsidian 类由 main.ts 注入。
 */

export const KNOMATE_VIEW_TYPE = "knomate-view";

export type RegisterablePlugin = {
  app: unknown;
  registerView(type: string, factory: unknown): void;
  addSettingTab(tab: unknown): void;
  addCommand(command: { id: string; name: string; callback: () => void | Promise<void> }): void;
};

export type PluginRegistrationAdapters = {
  createView(plugin: RegisterablePlugin): unknown;
  createSettingTab(plugin: RegisterablePlugin): unknown;
  openChat(): void | Promise<void>;
  rebuildIndex(): void | Promise<void>;
  showIndexStatus(): void | Promise<void>;
};

/**
 * 注册侧边栏、设置页和 MVP 命令。
 * @param plugin Obsidian Plugin 的最小可测试接口
 * @param adapters Obsidian 运行时相关适配器
 */
export function registerKnoMatePluginFeatures(
  plugin: RegisterablePlugin,
  adapters: Partial<PluginRegistrationAdapters> = {}
): void {
  plugin.registerView(KNOMATE_VIEW_TYPE, (leaf: unknown) => {
    const viewFactory = adapters.createView?.(plugin);
    if (typeof viewFactory === "function") {
      return viewFactory(leaf);
    }
    return viewFactory;
  });
  plugin.addSettingTab(adapters.createSettingTab?.(plugin) ?? {});
  plugin.addCommand({
    id: "open-knomate-chat",
    name: "Open KnoMate chat",
    callback: () => adapters.openChat?.()
  });
  plugin.addCommand({
    id: "rebuild-knomate-index",
    name: "Rebuild KnoMate index",
    callback: () => adapters.rebuildIndex?.()
  });
  plugin.addCommand({
    id: "show-knomate-index-status",
    name: "Show KnoMate index status",
    callback: () => adapters.showIndexStatus?.()
  });
}
