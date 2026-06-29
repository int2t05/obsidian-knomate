/**
 * 文件功能：定义插件和后端之间的 WebSocket 事件包络。
 * 边界说明：事件只承载必要状态和工具结果，不直接暴露 API key 或完整 Vault 快照。
 */

import type { KnoMateError } from "./errors";
import type { TaskStatus } from "./tasks";
import type { ToolCallEnvelope, ToolResultEnvelope, WritePreviewPayload } from "./tools";

export type BackendEvent =
  | { event: "ready"; connectionId: string }
  | { event: "message"; taskId?: string; content: string }
  | { event: "delta"; taskId?: string; content: string }
  | { event: "error"; taskId?: string; error: KnoMateError }
  | { event: "task_status"; taskId?: string; status: TaskStatus }
  | ({ event: "tool_call" } & ToolCallEnvelope)
  | { event: "write_preview"; taskId: string; preview: WritePreviewPayload };

export type PluginEvent =
  | { event: "user_message"; taskId?: string; content: string }
  | ({ event: "tool_result" } & ToolResultEnvelope)
  | { event: "write_decision"; taskId: string; accepted: boolean; proposalId?: string }
  | { event: "cancel_task"; taskId: string }
  | { event: "heartbeat"; timestamp?: number };

export type KnoMateEvent = BackendEvent | PluginEvent;

export const knownEventNames = [
  "ready",
  "message",
  "delta",
  "error",
  "task_status",
  "tool_call",
  "write_preview",
  "user_message",
  "tool_result",
  "write_decision",
  "cancel_task",
  "heartbeat"
] as const;
