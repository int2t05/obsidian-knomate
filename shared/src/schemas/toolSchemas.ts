/**
 * 文件功能：定义 Agent 工具的 JSON Schema。
 * 边界说明：后端和插件都要使用同一份 schema 校验工具参数。
 */

import type { ToolDefinition, ToolName } from "../protocol/tools";

const noArgumentsSchema = {
  type: "object",
  additionalProperties: false,
  properties: {}
} as const;

export const toolArgumentSchemas: Record<ToolName, Record<string, unknown>> = {
  read_current_note: noArgumentsSchema,
  search_notes: {
    type: "object",
    additionalProperties: false,
    required: ["query"],
    properties: {
      query: { type: "string", minLength: 1 },
      topK: { type: "integer", minimum: 1, maximum: 20 }
    }
  },
  get_note_by_path: {
    type: "object",
    additionalProperties: false,
    required: ["path"],
    properties: {
      path: { type: "string", minLength: 1 }
    }
  },
  web_search: {
    type: "object",
    additionalProperties: false,
    required: ["query"],
    properties: {
      query: { type: "string", minLength: 1 },
      limit: { type: "integer", minimum: 1, maximum: 10 }
    }
  },
  propose_note_write: {
    type: "object",
    additionalProperties: false,
    required: ["action", "targetPath", "content"],
    properties: {
      action: { enum: ["create_note", "append_to_current_note", "update_note"] },
      targetPath: { type: "string", minLength: 1 },
      content: { type: "string" },
      previousContent: { type: "string" }
    }
  }
};

const toolDefinitions: ToolDefinition[] = [
  {
    name: "read_current_note",
    description: "读取当前打开笔记上下文",
    parameters: toolArgumentSchemas.read_current_note,
    scope: "plugin",
    readOnly: true,
    requiresConfirmation: false
  },
  {
    name: "search_notes",
    description: "基于关键词和向量索引检索笔记片段",
    parameters: toolArgumentSchemas.search_notes,
    scope: "plugin",
    readOnly: true,
    requiresConfirmation: false
  },
  {
    name: "get_note_by_path",
    description: "读取指定路径笔记",
    parameters: toolArgumentSchemas.get_note_by_path,
    scope: "plugin",
    readOnly: true,
    requiresConfirmation: false
  },
  {
    name: "web_search",
    description: "执行可选联网搜索，默认关闭",
    parameters: toolArgumentSchemas.web_search,
    scope: "backend",
    readOnly: true,
    requiresConfirmation: false
  },
  {
    name: "propose_note_write",
    description: "生成写回建议和预览，不直接写入 Vault",
    parameters: toolArgumentSchemas.propose_note_write,
    scope: "plugin",
    readOnly: false,
    requiresConfirmation: true
  }
];

/**
 * 获取所有 MVP 内置工具定义。
 * @returns 可传给模型和工具注册器的工具定义
 */
export function getBuiltInToolDefinitions(): ToolDefinition[] {
  return toolDefinitions.map((tool) => ({ ...tool, parameters: cloneSchema(tool.parameters) }));
}

function cloneSchema<T>(value: T): T {
  return JSON.parse(JSON.stringify(value)) as T;
}
