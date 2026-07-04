import { describe, expect, test } from "vitest";
import { createChatState } from "../src/chat/chatState";
import { createKnoMateClientController, type KnoMateSocketLike } from "../src/ws/KnoMateClient";

class TestSocket implements KnoMateSocketLike {
  sent: string[] = [];
  listeners = new Map<string, Array<(event?: unknown) => void>>();

  addEventListener(type: string, listener: (event?: unknown) => void): void {
    this.listeners.set(type, [...(this.listeners.get(type) ?? []), listener]);
  }

  send(data: string): void {
    this.sent.push(data);
  }

  close(): void {
    this.emit("close");
  }

  emit(type: string, event?: unknown): void {
    for (const listener of this.listeners.get(type) ?? []) {
      listener(event);
    }
  }
}

describe("KnoMateClient", () => {
  test("updates connection status and chat state from backend events", () => {
    const controller = createKnoMateClientController(createChatState());

    controller.receive({ event: "ready", connectionId: "conn-1" });
    controller.receive({ event: "delta", content: "片段" });
    controller.receive({ event: "message", content: "完整回答" });

    expect(controller.state.connection).toBe("connected");
    expect(controller.state.chat.messages.at(-1)?.content).toBe("完整回答");
  });

  test("records invalid backend events as structured errors", () => {
    const controller = createKnoMateClientController(createChatState());

    controller.receive({ event: "unknown" });

    expect(controller.state.chat.lastError?.code).toBe("INVALID_EVENT");
  });

  test("dispatches tool calls to the configured executor", async () => {
    const calls: string[] = [];
    const sentResults: unknown[] = [];
    const controller = createKnoMateClientController(createChatState(), {
      async executeTool(call) {
        calls.push(call.tool);
        return { taskId: call.taskId, callId: call.callId, ok: true, result: { ok: true } };
      },
      sendToolResult(result) {
        sentResults.push(result);
      }
    });

    await controller.receive({
      event: "tool_call",
      taskId: "task-1",
      callId: "call-1",
      tool: "search_notes",
      arguments: { query: "KnoMate" }
    });

    expect(calls).toEqual(["search_notes"]);
    expect(sentResults).toEqual([{ taskId: "task-1", callId: "call-1", ok: true, result: { ok: true } }]);
    expect(controller.state.chat.lastError).toBeUndefined();
  });

  test("stores pending write previews for the UI", () => {
    const controller = createKnoMateClientController(createChatState());

    controller.receive({
      event: "write_preview",
      taskId: "task-1",
      preview: {
        proposalId: "proposal-1",
        operation: "create_note",
        targetPath: "KnoMate/Inbox/New.md",
        content: "# New",
        summary: "New",
        sources: []
      }
    });

    expect(controller.state.pendingWritePreview?.preview.proposalId).toBe("proposal-1");
  });

  test("accepts a pending write preview through the local write handler before notifying backend", async () => {
    const decisions: unknown[] = [];
    const controller = createKnoMateClientController(createChatState(), {
      async handleWriteDecision(input) {
        decisions.push(input);
        return { ok: true, path: input.preview.targetPath };
      },
      sendWriteDecision(decision) {
        decisions.push(decision);
      }
    });
    await controller.receive({
      event: "write_preview",
      taskId: "task-1",
      preview: {
        proposalId: "proposal-1",
        operation: "create_note",
        targetPath: "KnoMate/Inbox/New.md",
        content: "# New",
        summary: "New",
        sources: []
      }
    });

    await controller.acceptWritePreview("task-1");

    expect(controller.state.pendingWritePreview).toBeUndefined();
    expect(controller.state.chat.status).toBe("completed");
    expect(decisions).toEqual([
      {
        accepted: true,
        preview: {
          proposalId: "proposal-1",
          operation: "create_note",
          targetPath: "KnoMate/Inbox/New.md",
          content: "# New",
          summary: "New",
          sources: []
        }
      },
      { taskId: "task-1", accepted: true, proposalId: "proposal-1" }
    ]);
  });

  test("connects to a WebSocket transport and sends plugin events", async () => {
    const sockets: TestSocket[] = [];
    const controller = createKnoMateClientController(createChatState(), {
      createSocket(url) {
        expect(url).toBe("ws://127.0.0.1:48765");
        const socket = new TestSocket();
        sockets.push(socket);
        return socket;
      }
    });

    controller.connect("ws://127.0.0.1:48765");
    sockets[0]?.emit("open");
    await controller.sendUserMessage("hello");
    await controller.sendToolResult({ taskId: "task-1", callId: "call-1", ok: true, result: { done: true } });
    await controller.sendWriteDecision({ taskId: "task-1", accepted: true, proposalId: "proposal-1" });

    expect(controller.state.connection).toBe("connected");
    expect(sockets[0]?.sent.map((item) => JSON.parse(item))).toEqual([
      { event: "user_message", content: "hello", messages: [] },
      { event: "tool_result", taskId: "task-1", callId: "call-1", ok: true, result: { done: true } },
      { event: "write_decision", taskId: "task-1", accepted: true, proposalId: "proposal-1" }
    ]);
  });

  test("notifies subscribers when async backend events update state", async () => {
    const controller = createKnoMateClientController(createChatState());
    let notifications = 0;
    const unsubscribe = controller.subscribe(() => {
      notifications += 1;
    });

    await controller.receive({ event: "message", content: "异步回复" });
    unsubscribe();
    await controller.receive({ event: "message", content: "不会再通知" });

    expect(notifications).toBe(1);
    expect(controller.state.chat.messages.at(-1)?.content).toBe("不会再通知");
  });
});
