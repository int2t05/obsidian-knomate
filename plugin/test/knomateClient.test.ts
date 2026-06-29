import { describe, expect, test } from "vitest";
import { createChatState } from "../src/chat/chatState";
import { createKnoMateClientController } from "../src/ws/KnoMateClient";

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
    const controller = createKnoMateClientController(createChatState(), {
      async executeTool(call) {
        calls.push(call.tool);
        return { taskId: call.taskId, callId: call.callId, ok: true, result: { ok: true } };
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

    expect(controller.state.pendingWritePreview?.proposalId).toBe("proposal-1");
  });
});
