import { afterEach, describe, expect, test } from "vitest";
import WebSocket from "ws";
import { startKnoMateWebSocketServer, type KnoMateWebSocketServer } from "../src/server/websocketServer";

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
});
