/**
 * 文件功能：定义 Agent 工具调用协议和内置工具元数据。
 * 边界说明：写入类工具只能产生预览，真正写 Vault 必须由插件确认后执行。
 */

import type { KnoMateError } from "./errors";

export type ToolName =
  | "read_current_note"
  | "search_notes"
  | "get_note_by_path"
  | "web_search"
  | "propose_note_write";

export type ToolScope = "plugin" | "backend";

export type WriteAction = "create_note" | "append_to_current_note" | "update_note";

export type SourceReference =
  | {
      type: "local";
      path: string;
      title?: string;
      heading?: string;
    }
  | {
      type: "web";
      url: string;
      title?: string;
    };

export type WritePreviewDiffLine = {
  type: "added" | "removed" | "unchanged";
  content: string;
};

export type WritePreviewPayload = {
  proposalId: string;
  operation: WriteAction;
  targetPath: string;
  content: string;
  summary: string;
  sources: SourceReference[];
  diff?: WritePreviewDiffLine[];
};

export type ToolDefinition = {
  name: ToolName;
  description: string;
  parameters: Record<string, unknown>;
  scope: ToolScope;
  readOnly: boolean;
  requiresConfirmation: boolean;
};

export type ToolCallEnvelope = {
  taskId: string;
  callId: string;
  tool: string;
  arguments: Record<string, unknown>;
};

export type ToolResultEnvelope =
  | {
      taskId: string;
      callId: string;
      ok: true;
      result: unknown;
    }
  | {
      taskId: string;
      callId: string;
      ok: false;
      error: KnoMateError;
    };

const toolOrder: ToolName[] = [
  "read_current_note",
  "search_notes",
  "get_note_by_path",
  "web_search",
  "propose_note_write"
];

/**
 * 返回 MVP 内置工具名顺序。
 * @returns 固定顺序的工具名列表
 */
export function getBuiltInToolNames(): ToolName[] {
  return [...toolOrder];
}
