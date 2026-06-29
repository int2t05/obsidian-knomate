/**
 * 文件功能：提供 Obsidian 设置页分组骨架。
 * 边界说明：设置页负责展示配置项，不在 UI 中明文展示 API key。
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
  // TODO: 接入真实 Obsidian SettingTab 控件，并确保 API key 字段使用 password 输入和脱敏显示。
  return [
    { title: "后端", fields: ["host", "port"] },
    { title: "模型", fields: ["ollama", "openai-compatible", "embeddingModel"] },
    { title: "联网搜索", fields: ["enabled", "provider", "apiKey"] },
    { title: "索引", fields: ["enabled", "topK", "chunkSize"] },
    { title: "写回", fields: ["defaultDirectory"] }
  ];
}
