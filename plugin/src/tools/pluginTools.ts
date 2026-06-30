/**
 * 文件功能：执行后端请求的插件端 Obsidian 工具。
 * 边界说明：所有 Vault 相关读取和写回预览都在插件端执行，后端不得绕过这里。
 */

import {
  createKnoMateError,
  DEFAULT_TOP_K,
  validateToolArguments,
  type ToolCallEnvelope,
  type ToolResultEnvelope
} from "@knomate/shared";
import { createWritePreview } from "../writeback/writePreview";

export type SearchNoteResult = {
  path: string;
  title: string;
  heading?: string;
  snippet: string;
  score: number;
  sourceType?: "keyword" | "vector" | "keyword+vector";
  lineRange?: {
    start: number;
    end: number;
  };
};

export type PluginToolAdapter = {
  getCurrentNotePath(): Promise<string | undefined>;
  readNoteByPath(path: string): Promise<string | undefined>;
  searchNotes(query: string, topK: number): Promise<SearchNoteResult[]>;
};

export type PluginToolExecutor = {
  execute(call: ToolCallEnvelope): Promise<ToolResultEnvelope>;
};

/**
 * 创建插件工具执行器。
 * @param adapter Obsidian 工作区、Vault 和索引适配器
 * @returns 可处理 tool_call 的执行器
 */
export function createPluginToolExecutor(adapter: PluginToolAdapter): PluginToolExecutor {
  return {
    async execute(call) {
      const validation = validateToolArguments(call.tool, call.arguments);
      if (!validation.ok) {
        return { taskId: call.taskId, callId: call.callId, ok: false, error: validation.error };
      }

      if (call.tool === "read_current_note") {
        const path = await adapter.getCurrentNotePath();
        if (!path) {
          return {
            taskId: call.taskId,
            callId: call.callId,
            ok: false,
            error: createKnoMateError("NO_ACTIVE_NOTE", "当前没有打开的 Markdown 笔记")
          };
        }
        const content = await adapter.readNoteByPath(path);
        return { taskId: call.taskId, callId: call.callId, ok: true, result: { path, content } };
      }

      if (call.tool === "get_note_by_path") {
        const path = String(call.arguments.path);
        const content = await adapter.readNoteByPath(path);
        if (content === undefined) {
          return { taskId: call.taskId, callId: call.callId, ok: false, error: createKnoMateError("NOTE_NOT_FOUND", `未找到笔记: ${path}`) };
        }
        return { taskId: call.taskId, callId: call.callId, ok: true, result: { path, content } };
      }

      if (call.tool === "search_notes") {
        const query = String(call.arguments.query);
        const topK = typeof call.arguments.topK === "number" ? call.arguments.topK : DEFAULT_TOP_K;
        const matches = await adapter.searchNotes(query, topK);
        return { taskId: call.taskId, callId: call.callId, ok: true, result: { matches } };
      }

      if (call.tool === "propose_note_write") {
        const proposal = {
          action: call.arguments.action as never,
          targetPath: String(call.arguments.targetPath),
          content: String(call.arguments.content)
        };
        const previousContent = typeof call.arguments.previousContent === "string" ? call.arguments.previousContent : undefined;
        return {
          taskId: call.taskId,
          callId: call.callId,
          ok: true,
          result: {
            preview: createWritePreview(previousContent === undefined ? proposal : { ...proposal, previousContent })
          }
        };
      }

      return { taskId: call.taskId, callId: call.callId, ok: false, error: createKnoMateError("UNKNOWN_TOOL", `未知插件工具: ${call.tool}`) };
    }
  };
}
