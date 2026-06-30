/**
 * 文件功能：提供 KnoMate 设置项的可测试分组元数据。
 * 边界说明：该文件不依赖 Obsidian 运行时，仅描述配置结构。
 */

import type { KnoMateSettings } from "./KnoMateSettings";

export type SettingGroup = {
  title: string;
  fields: string[];
};

/**
 * 生成设置页分组描述。
 * @param _settings 当前插件设置
 * @returns 设置页分组和字段路径
 */
export function createSettingGroups(_settings: KnoMateSettings): SettingGroup[] {
  return [
    { title: "后端", fields: ["backend.host", "backend.port"] },
    {
      title: "模型",
      fields: [
        "ollama.baseUrl",
        "ollama.model",
        "ollama.embeddingModel",
        "openAICompatible.baseUrl",
        "openAICompatible.apiKey",
        "openAICompatible.model"
      ]
    },
    { title: "联网搜索", fields: ["webSearch.enabled", "webSearch.provider", "webSearch.apiKey"] },
    { title: "索引", fields: ["indexing.enabled", "indexing.topK", "indexing.chunkSize"] },
    { title: "写回", fields: ["writeBack.defaultDirectory"] }
  ];
}
