/**
 * 文件功能：启动 KnoMate 本地 WebSocket 服务。
 * 边界说明：服务只处理协议事件和 Agent 入口，不直接访问 Obsidian Vault。
 */

import { createServer } from "node:http";
import { randomUUID } from "node:crypto";
import { WebSocketServer } from "ws";
import { createKnoMateError, DEFAULT_TOOL_TIMEOUT_MS } from "@knomate/shared";
import type { AgentRunner } from "../agent/AgentRunner";
import { SessionStore } from "../agent/SessionStore";
import { createPluginToolBridge, type PluginToolBridge } from "../tools/pluginToolBridge";
import {
  getMessageEventName,
  handleCancelTask,
  handleHeartbeat,
  handleToolResult,
  handleUserMessage,
  handleWriteDecision,
  parseAndValidate,
  type TaskState
} from "./messageHandlers";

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
 * 启动本地 WebSocket 服务。内建 HTTP 服务器提供 /health 端点，便于插件侧健康检查。
 * @param options 主机、端口和连接级 Agent 创建器
 * @returns 可关闭的服务句柄
 */
export async function startKnoMateWebSocketServer(options: WebSocketServerOptions): Promise<KnoMateWebSocketServer> {
  // 先创建 HTTP 服务器，提供 /health 端点（含 CORS 和私有网络访问头），再附加 WebSocket
  const httpServer = createServer((_req, res) => {
    // OPTIONS 预检请求直接返回 204
    if (_req.method === "OPTIONS") {
      res.writeHead(204, {
        "access-control-allow-origin": "*",
        "access-control-allow-methods": "GET, OPTIONS",
        "access-control-allow-headers": "*",
        "access-control-allow-private-network": "true"
      });
      res.end();
      return;
    }
    res.writeHead(200, {
      "content-type": "text/plain",
      "access-control-allow-origin": "*",
      "access-control-allow-private-network": "true"
    });
    res.end("ok");
  });

  const server = new WebSocketServer({ server: httpServer });

  await new Promise<void>((resolve) => httpServer.listen(options.port, options.host, resolve));

  server.on("connection", (socket) => {
    const connectionId = randomUUID();
    let cancelledTaskId: string | undefined;
    let queue = Promise.resolve();
    const sessionStore = new SessionStore();
    const bridge = createPluginToolBridge({
      timeoutMs: options.toolTimeoutMs ?? DEFAULT_TOOL_TIMEOUT_MS,
      sendToolCall(call) {
        socket.send(JSON.stringify({ event: "tool_call", ...call }));
      }
    });

    socket.send(JSON.stringify({ event: "ready", connectionId }));

    socket.on("message", (data) => {
      const raw = data.toString();
      const taskState: TaskState = {
        get cancelledTaskId() { return cancelledTaskId; },
        sessionStore,
        setCancelledTaskId(taskId: string) { cancelledTaskId = taskId; }
      };
      const handleError = (error: unknown) => {
        socket.send(JSON.stringify({
          event: "error",
          error: createKnoMateError("MODEL_REQUEST_FAILED", String(error))
        }));
      };

      // 解析一次，避免在队列判断和路由中各解析一遍
      const parsed = parseAndValidate(raw);
      if (!parsed.ok) {
        socket.send(JSON.stringify({ event: "error", error: parsed.error }));
        return;
      }

      if (parsed.event !== "user_message") {
        void dispatchMessage(parsed, options, bridge, socket, taskState).catch(handleError);
        return;
      }

      queue = queue
        .then(() => dispatchMessage(parsed, options, bridge, socket, taskState))
        .catch(handleError);
    });

    socket.once("close", () => bridge.destroy("websocket closed"));
    socket.once("error", () => bridge.destroy("websocket error"));
  });

  const address = httpServer.address();
  const port = typeof address === "object" && address ? address.port : options.port;

  return {
    port,
    close() {
      for (const client of server.clients) {
        client.close();
      }
      return new Promise<void>((resolve, reject) => {
        server.close((error) => {
          if (error) { reject(error); return; }
          httpServer.close((err) => {
            if (err) { reject(err); return; }
            resolve();
          });
        });
      });
    }
  };
}

type ParsedMessage = { ok: true; event: string; data: Record<string, unknown> };

/**
 * 根据事件类型将已解析的消息分发到对应 handler。
 */
async function dispatchMessage(
  parsed: ParsedMessage,
  options: WebSocketServerOptions,
  bridge: PluginToolBridge,
  socket: { send(data: string): void },
  taskState: TaskState
): Promise<void> {
  switch (parsed.event) {
    case "heartbeat":
      return handleHeartbeat(socket);

    case "tool_result":
      return handleToolResult(parsed.data, bridge);

    case "write_decision":
      return handleWriteDecision(parsed.data, socket);

    case "cancel_task":
      return handleCancelTask(parsed.data, bridge, socket, taskState);

    case "user_message":
      await handleUserMessage(parsed.data, options, bridge, socket, taskState);
      return;

    default:
      return;
  }
}
