/**
 * 文件功能：启动 KnoMate 本地 WebSocket 服务。
 * 边界说明：服务只处理协议事件和 Agent 入口，不直接访问 Obsidian Vault。
 */

import { randomUUID } from "node:crypto";
import { WebSocketServer } from "ws";
import {
  createKnoMateError,
  validateEventEnvelope,
  type ToolResultEnvelope,
  type WritePreviewPayload
} from "@knomate/shared";
import { AgentLoop } from "../agent/AgentLoop";
import type { AgentRunner } from "../agent/AgentRunner";
import { SessionStore } from "../agent/SessionStore";
import { createPluginToolBridge, type PluginToolBridge } from "../tools/pluginToolBridge";

export type WebSocketServerOptions = {
  host: string;
  port: number;
  toolTimeoutMs?: number;
  createRunner?: (bridge: PluginToolBridge) => AgentRunner;
};

export type KnoMateWebSocketServer = {
  port: number;
  close(): Promise<void>;
};

/**
 * 启动本地 WebSocket 服务。
 * @param options 主机、端口和连接级 Agent 创建器
 * @returns 可关闭的服务句柄
 */
export async function startKnoMateWebSocketServer(options: WebSocketServerOptions): Promise<KnoMateWebSocketServer> {
  const server = new WebSocketServer({ host: options.host, port: options.port });

  await new Promise<void>((resolve) => server.once("listening", resolve));

  server.on("connection", (socket) => {
    const connectionId = randomUUID();
    let cancelledTaskId: string | undefined;
    let queue = Promise.resolve();
    const sessionStore = new SessionStore();
    const bridge = createPluginToolBridge({
      timeoutMs: options.toolTimeoutMs ?? 30_000,
      sendToolCall(call) {
        socket.send(JSON.stringify({ event: "tool_call", ...call }));
      }
    });

    socket.send(JSON.stringify({ event: "ready", connectionId }));

    socket.on("message", (data) => {
      const raw = data.toString();
      const taskState = {
        get cancelledTaskId() {
          return cancelledTaskId;
        },
        sessionStore,
        setCancelledTaskId(taskId: string) {
          cancelledTaskId = taskId;
        }
      };
      const handleError = (error: unknown) => {
        socket.send(JSON.stringify({
          event: "error",
          error: createKnoMateError("MODEL_REQUEST_FAILED", String(error))
        }));
      };

      if (!isUserMessage(raw)) {
        void handleClientMessage(raw, options, bridge, socket, taskState).catch(handleError);
        return;
      }

      queue = queue
        .then(() => handleClientMessage(raw, options, bridge, socket, taskState))
        .catch(handleError);
    });

    socket.once("close", () => bridge.destroy("websocket closed"));
    socket.once("error", () => bridge.destroy("websocket error"));
  });

  const address = server.address();
  const port = typeof address === "object" && address ? address.port : options.port;

  return {
    port,
    close() {
      for (const client of server.clients) {
        client.close();
      }
      return new Promise((resolve, reject) => {
        server.close((error) => {
          if (error) {
            reject(error);
            return;
          }
          resolve();
        });
      });
    }
  };
}

type ConnectionTaskState = {
  readonly cancelledTaskId: string | undefined;
  readonly sessionStore: SessionStore;
  setCancelledTaskId(taskId: string): void;
};

async function handleClientMessage(
  raw: string,
  options: WebSocketServerOptions,
  bridge: PluginToolBridge,
  socket: { send(data: string): void },
  taskState: ConnectionTaskState
): Promise<void> {
  const parsed = parseClientMessage(raw);
  if (!parsed.ok) {
    socket.send(JSON.stringify({ event: "error", error: parsed.error }));
    return;
  }

  const validation = validateEventEnvelope(parsed.value);
  if (!validation.ok) {
    socket.send(JSON.stringify({ event: "error", error: validation.error }));
    return;
  }

  if (parsed.value.event === "heartbeat") {
    socket.send(JSON.stringify({ event: "ready", connectionId: "heartbeat" }));
    return;
  }

  if (parsed.value.event === "tool_result" && isToolResult(parsed.value)) {
    bridge.resolveToolResult(parsed.value);
    return;
  }

  if (parsed.value.event === "write_decision" && isWriteDecision(parsed.value)) {
    const status = parsed.value.accepted ? "writing_note" : "cancelled";
    socket.send(JSON.stringify({ event: "task_status", taskId: parsed.value.taskId, status }));
    return;
  }

  if (parsed.value.event === "cancel_task" && typeof parsed.value.taskId === "string") {
    taskState.setCancelledTaskId(parsed.value.taskId);
    bridge.destroy(`task cancelled: ${parsed.value.taskId}`);
    socket.send(JSON.stringify({ event: "task_status", taskId: parsed.value.taskId, status: "cancelled" }));
    return;
  }

  if (parsed.value.event !== "user_message" || typeof parsed.value.content !== "string") {
    return;
  }

  const taskId = typeof parsed.value.taskId === "string" ? parsed.value.taskId : randomUUID();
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
        // 工具调用时更新状态，让用户看到 Agent 正在执行什么操作
        const status = tool === "web_search" ? "web_searching" : "searching_notes";
        socket.send(JSON.stringify({ event: "task_status", taskId, status }));
      },
      onWritePreview(preview: WritePreviewPayload) {
        socket.send(JSON.stringify({ event: "write_preview", taskId, preview }));
      }
    },
    taskState.sessionStore
  );

  try {
    const result = await loop.runUserMessage(parsed.value.content, taskId);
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

function parseClientMessage(raw: string) {
  try {
    return { ok: true as const, value: JSON.parse(raw) as Record<string, unknown> };
  } catch (error) {
    return {
      ok: false as const,
      error: createKnoMateError("INVALID_JSON", "WebSocket 消息不是合法 JSON", String(error))
    };
  }
}

function isUserMessage(raw: string): boolean {
  try {
    const value = JSON.parse(raw) as { event?: unknown };
    return value.event === "user_message";
  } catch {
    return false;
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
