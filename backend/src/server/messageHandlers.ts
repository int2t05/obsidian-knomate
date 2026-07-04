/**
 * 文件功能：处理 WebSocket 客户端事件，每种事件类型一个独立 handler。
 * 边界说明：handler 不直接访问 Vault，只操作 AgentLoop、ToolBridge 和 WebSocket。
 */

import { randomUUID } from "node:crypto";
import {
  createKnoMateError,
  validateEventEnvelope,
  type ToolResultEnvelope,
  type WritePreviewPayload
} from "@knomate/shared";
import { AgentLoop } from "../agent/AgentLoop";
import type { PluginToolBridge } from "../tools/pluginToolBridge";
import type { WebSocketServerOptions } from "./websocketServer";

/**
 * 解析并校验客户端消息，返回事件名和记录对象。
 */
export function parseAndValidate(raw: string) {
  const parsed = parseJson(raw);
  if (!parsed.ok) {
    return parsed;
  }
  const validation = validateEventEnvelope(parsed.value);
  if (!validation.ok) {
    return { ok: false as const, error: validation.error };
  }
  return { ok: true as const, event: parsed.value.event as string, data: parsed.value };
}

/**
 * 轻量解析获取事件名，用于队列调度，避免与 routeMessage 内的完整解析重复。
 * 返回事件名字符串，解析失败返回 undefined。
 */
export function getMessageEventName(raw: string): string | undefined {
  try {
    const value = JSON.parse(raw) as { event?: unknown };
    return typeof value.event === "string" ? value.event : undefined;
  } catch {
    return undefined;
  }
}

export type SocketSender = { send(data: string): void };

export type TaskState = {
  readonly cancelledTaskId: string | undefined;
  setCancelledTaskId(taskId: string): void;
};

/** 心跳响应 */
export function handleHeartbeat(socket: SocketSender): void {
  socket.send(JSON.stringify({ event: "ready", connectionId: "heartbeat" }));
}

/** 插件工具执行结果回传 */
export function handleToolResult(data: Record<string, unknown>, bridge: PluginToolBridge): void {
  if (isToolResult(data)) {
    bridge.resolveToolResult(data);
  }
}

/** 写回确认结果 */
export function handleWriteDecision(data: Record<string, unknown>, socket: SocketSender): void {
  if (!isWriteDecision(data)) {
    return;
  }
  const status = data.accepted ? "writing_note" : "cancelled";
  socket.send(JSON.stringify({ event: "task_status", taskId: data.taskId, status }));
}

/** 取消正在运行的任务 */
export function handleCancelTask(data: Record<string, unknown>, bridge: PluginToolBridge, socket: SocketSender, taskState: TaskState): void {
  if (typeof data.taskId !== "string") {
    return;
  }
  taskState.setCancelledTaskId(data.taskId);
  bridge.destroy(`task cancelled: ${data.taskId}`);
  socket.send(JSON.stringify({ event: "task_status", taskId: data.taskId, status: "cancelled" }));
}

/** 用户消息——创建 AgentLoop 并执行 */
export async function handleUserMessage(
  data: Record<string, unknown>,
  options: WebSocketServerOptions,
  bridge: PluginToolBridge,
  socket: SocketSender,
  taskState: TaskState
): Promise<void> {
  const content = typeof data.content === "string" ? data.content : "";
  const taskId = typeof data.taskId === "string" ? data.taskId : randomUUID();
  // 插件端传来的历史消息（多轮对话上下文）
  const history = Array.isArray(data.messages) ? (data.messages as Array<{ role: string; content: string }>).filter(
    (m): m is { role: "user" | "assistant"; content: string } => m.role === "user" || m.role === "assistant"
  ) : undefined;
  if (!options.createRunner) {
    socket.send(JSON.stringify({
      event: "error",
      taskId,
      error: createKnoMateError("MODEL_CONFIG_MISSING", "Agent runner is not configured")
    }));
    return;
  }

  const loop = new AgentLoop(
    options.createRunner(bridge),
    {
      onStatus(status) {
        socket.send(JSON.stringify({ event: "task_status", taskId, status }));
      },
      onDelta(content) {
        socket.send(JSON.stringify({ event: "delta", taskId, content }));
      },
      onMessage(content) {
        socket.send(JSON.stringify({ event: "message", taskId, content }));
      },
      onToolCall(tool) {
        const status = tool === "web_search" ? "web_searching" : "searching_notes";
        socket.send(JSON.stringify({ event: "task_status", taskId, status }));
      },
      onWritePreview(preview: WritePreviewPayload) {
        socket.send(JSON.stringify({ event: "write_preview", taskId, preview }));
      }
    }
  );

  try {
    const result = await loop.runUserMessage(content, taskId, history);
    if (taskState.cancelledTaskId === taskId) {
      return;
    }
    if (!result.ok) {
      socket.send(JSON.stringify({ event: "error", taskId, error: result.error }));
    }
  } catch (error) {
    socket.send(JSON.stringify({
      event: "error",
      taskId,
      error: createKnoMateError("MODEL_REQUEST_FAILED", String(error))
    }));
  }
}

function parseJson(raw: string) {
  try {
    return { ok: true as const, value: JSON.parse(raw) as Record<string, unknown> };
  } catch (error) {
    return {
      ok: false as const,
      error: createKnoMateError("INVALID_JSON", "WebSocket 消息不是合法 JSON", String(error))
    };
  }
}

function isToolResult(value: Record<string, unknown>): value is ToolResultEnvelope {
  if (typeof value.taskId !== "string" || typeof value.callId !== "string" || typeof value.ok !== "boolean") {
    return false;
  }
  return value.ok ? Object.prototype.hasOwnProperty.call(value, "result") : typeof value.error === "object" && value.error !== null;
}

function isWriteDecision(value: Record<string, unknown>): value is { taskId: string; accepted: boolean; proposalId?: string } {
  return typeof value.taskId === "string" && typeof value.accepted === "boolean";
}
