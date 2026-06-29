/**
 * 文件功能：启动 KnoMate 本地 WebSocket 服务。
 * 边界说明：服务只处理协议事件和 Agent 入口，不直接访问 Obsidian Vault。
 */

import { randomUUID } from "node:crypto";
import { WebSocketServer } from "ws";
import { createKnoMateError, validateEventEnvelope } from "@knomate/shared";
import { AgentLoop } from "../agent/AgentLoop";
import type { AgentRunner } from "../agent/AgentRunner";

export type WebSocketServerOptions = {
  host: string;
  port: number;
  runner?: AgentRunner;
};

export type KnoMateWebSocketServer = {
  port: number;
  close(): Promise<void>;
};

/**
 * 启动本地 WebSocket 服务。
 * @param options 主机和端口配置，端口 0 表示自动分配
 * @returns 可关闭的服务句柄
 */
export async function startKnoMateWebSocketServer(options: WebSocketServerOptions): Promise<KnoMateWebSocketServer> {
  const server = new WebSocketServer({ host: options.host, port: options.port });

  await new Promise<void>((resolve) => server.once("listening", resolve));

  server.on("connection", (socket) => {
    socket.send(JSON.stringify({ event: "ready", connectionId: randomUUID() }));

    socket.on("message", (data) => {
      const parsed = parseClientMessage(data.toString());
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
      } else if (parsed.value.event === "user_message") {
        if (!options.runner) {
          socket.send(JSON.stringify({
            event: "error",
            taskId: typeof parsed.value.taskId === "string" ? parsed.value.taskId : undefined,
            error: createKnoMateError("MODEL_CONFIG_MISSING", "Agent runner is not configured")
          }));
          return;
        }

        const taskId = typeof parsed.value.taskId === "string" ? parsed.value.taskId : randomUUID();
        const loop = new AgentLoop(options.runner, {
          onStatus(status) {
            socket.send(JSON.stringify({ event: "task_status", taskId, status }));
          },
          onMessage(content) {
            socket.send(JSON.stringify({ event: "message", taskId, content }));
          }
        });
        void loop.runUserMessage(parsed.value.content as string, taskId).then((result) => {
          if (!result.ok) {
            socket.send(JSON.stringify({ event: "error", taskId, error: result.error }));
          }
        });
      }
    });
  });

  const address = server.address();
  const port = typeof address === "object" && address ? address.port : options.port;

  return {
    port,
    close() {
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
