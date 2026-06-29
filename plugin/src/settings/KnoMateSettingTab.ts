/**
 * 文件功能：提供 Obsidian 设置页骨架。
 * 边界说明：设置页负责显示配置项，不在 UI 中明文展示 API key。
 */

import type { KnoMateSettings } from "./KnoMateSettings";

export type SettingGroup = {
  title: string;
  fields: string[];
};

/**
 * 生成设置页分组描述。
 * @param _settings 当前插件设置
 * @returns 可供真实 Obsidian SettingTab 渲染的分组
 */
export function createSettingGroups(_settings: KnoMateSettings): SettingGroup[] {
  // TODO: 接入 Obsidian SettingTab，并为 API key 输入使用 password 类型控件。
  return [
    { title: "后端", fields: ["host", "port"] },
    { title: "模型", fields: ["ollama", "openai-compatible"] },
    { title: "联网搜索", fields: ["enabled", "provider"] },
    { title: "索引", fields: ["enabled", "topK", "chunkSize"] },
    { title: "写回", fields: ["defaultDirectory"] }
  ];
}
