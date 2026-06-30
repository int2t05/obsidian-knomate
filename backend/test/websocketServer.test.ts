import { afterEach, describe, expect, test } from "vitest";
import WebSocket from "ws";
import { startKnoMateWebSocketServer, type KnoMateWebSocketServer } from "../src/server/websocketServer";
import type { AgentRunner } from "../src/agent/AgentRunner";

let server: KnoMateWebSocketServer | undefined;

afterEach(async () => {
  await server?.close();
  server = undefined;
});

function readMessage(socket: WebSocket): Promise<Record<string, unknown>> {
  return new Promise((resolve) => {
    socket.once("message", (data) => resolve(JSON.parse(data.toString()) as Record<string, unknown>));
  });
}

function readMessages(socket: WebSocket, count: number): Promise<Array<Record<string, unknown>>> {
  return new Promise((resolve) => {
    const messages: Array<Record<string, unknown>> = [];
    const onMessage = (data: WebSocket.RawData) => {
      messages.push(JSON.parse(data.toString()) as Record<string, unknown>);
      if (messages.length === count) {
        socket.off("message", onMessage);
        resolve(messages);
      }
    };
    socket.on("message", onMessage);
  });
}

describe("KnoMate WebSocket server", () => {
  test("sends ready after client connection", async () => {
    server = await startKnoMateWebSocketServer({ host: "127.0.0.1", port: 0 });
    const socket = new WebSocket(`ws://127.0.0.1:${server.port}`);

    const ready = await readMessage(socket);
    socket.close();

    expect(ready.event).toBe("ready");
  });

  test("returns structured error for malformed JSON", async () => {
    server = await startKnoMateWebSocketServer({ host: "127.0.0.1", port: 0 });
    const socket = new WebSocket(`ws://127.0.0.1:${server.port}`);
    await readMessage(socket);

    const responsePromise = readMessage(socket);
    socket.send("{bad json");
    const response = await responsePromise;
    socket.close();

    expect(response.event).toBe("error");
    expect((response.error as { code: string }).code).toBe("INVALID_JSON");
  });

  test("runs user messages through the injected agent runner", async () => {
    const runner: AgentRunner = {
      async run() {
        return { ok: true, content: "agent reply", toolResults: [] };
      }
    };
    server = await startKnoMateWebSocketServer({ host: "127.0.0.1", port: 0, createRunner: () => runner });
    const socket = new WebSocket(`ws://127.0.0.1:${server.port}`);
    await readMessage(socket);

    const messagesPromise = readMessages(socket, 3);
    socket.send(JSON.stringify({ event: "user_message", taskId: "task-1", content: "hello" }));
    const [first, second, third] = await messagesPromise;
    socket.close();

    expect(first).toMatchObject({ event: "task_status", taskId: "task-1", status: "calling_model" });
    expect(second).toMatchObject({ event: "message", taskId: "task-1", content: "agent reply" });
    expect(third).toMatchObject({ event: "task_status", taskId: "task-1", status: "completed" });
  });

  test("routes plugin tool results back to the connection bridge", async () => {
    server = await startKnoMateWebSocketServer({
      host: "127.0.0.1",
      port: 0,
      createRunner: (bridge) => ({
        async run(request) {
          const result = await bridge.requestPluginTool({
            taskId: request.taskId ?? "task",
            callId: "call-1",
            tool: "search_notes",
            arguments: { query: "KnoMate" }
          });
          return {
            ok: true,
            content: result.ok ? "plugin tool completed" : "plugin tool failed",
            toolResults: [result]
          };
        }
      })
    });
    const socket = new WebSocket(`ws://127.0.0.1:${server.port}`);
    await readMessage(socket);

    const toolCallMessagesPromise = readMessages(socket, 2);
    socket.send(JSON.stringify({ event: "user_message", taskId: "task-1", content: "search" }));
    const [status, toolCall] = await toolCallMessagesPromise;
    const messagesPromise = readMessages(socket, 2);
    socket.send(JSON.stringify({
      event: "tool_result",
      taskId: "task-1",
      callId: "call-1",
      ok: true,
      result: { matches: [{ path: "Notes/KnoMate.md" }] }
    }));
    const [message, completed] = await messagesPromise;
    socket.close();

    expect(status).toMatchObject({ event: "task_status", taskId: "task-1", status: "calling_model" });
    expect(toolCall).toMatchObject({
      event: "tool_call",
      taskId: "task-1",
      callId: "call-1",
      tool: "search_notes",
      arguments: { query: "KnoMate" }
    });
    expect(message).toMatchObject({ event: "message", taskId: "task-1", content: "plugin tool completed" });
    expect(completed).toMatchObject({ event: "task_status", taskId: "task-1", status: "completed" });
  });
});
