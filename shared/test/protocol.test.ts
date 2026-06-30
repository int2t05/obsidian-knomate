import { describe, expect, test } from "vitest";
import { createKnoMateError, isTerminalTaskStatus, validateEventEnvelope } from "../src/index";

describe("shared protocol", () => {
  test("accepts a ready event envelope", () => {
    const result = validateEventEnvelope({ event: "ready", connectionId: "conn-1" });

    expect(result.ok).toBe(true);
  });

  test("rejects an unknown event envelope", () => {
    const result = validateEventEnvelope({ event: "surprise" });

    expect(result.ok).toBe(false);
    expect(result.error?.code).toBe("INVALID_EVENT");
  });

  test("recognizes every protocol event name", () => {
    const envelopes = [
      { event: "ready", connectionId: "conn-1" },
      { event: "message", content: "done" },
      { event: "delta", content: "part" },
      { event: "error", error: createKnoMateError("MODEL_TIMEOUT", "timeout") },
      { event: "task_status", status: "completed" },
      { event: "tool_call", taskId: "task-1", callId: "call-1", tool: "search_notes", arguments: {} },
      {
        event: "write_preview",
        taskId: "task-1",
        preview: {
          proposalId: "proposal-1",
          operation: "create_note",
          targetPath: "Inbox/New.md",
          content: "# New",
          summary: "Create",
          sources: []
        }
      },
      { event: "user_message", content: "hello" },
      { event: "tool_result", taskId: "task-1", callId: "call-1", ok: true, result: {} },
      { event: "write_decision", taskId: "task-1", accepted: false },
      { event: "cancel_task", taskId: "task-1" },
      { event: "heartbeat", timestamp: 1 }
    ];

    expect(envelopes.every((envelope) => validateEventEnvelope(envelope).ok)).toBe(true);
  });

  test("requires structured error envelopes to include code and message", () => {
    const result = validateEventEnvelope({ event: "error", error: { code: "MODEL_TIMEOUT" } });

    expect(result.ok).toBe(false);
    expect(result.error?.code).toBe("INVALID_EVENT");
  });

  test("accepts a complete write preview envelope", () => {
    const result = validateEventEnvelope({
      event: "write_preview",
      taskId: "task-1",
      preview: {
        proposalId: "proposal-1",
        operation: "update_note",
        targetPath: "Research/Note.md",
        content: "new content",
        summary: "Update note",
        sources: [{ type: "local", path: "Research/Source.md" }],
        diff: [{ type: "added", content: "new content" }]
      }
    });

    expect(result.ok).toBe(true);
  });

  test("rejects a write preview without a proposal id", () => {
    const result = validateEventEnvelope({
      event: "write_preview",
      taskId: "task-1",
      preview: {
        operation: "create_note",
        targetPath: "Research/Note.md",
        content: "new content",
        summary: "Create note",
        sources: []
      }
    });

    expect(result.ok).toBe(false);
    expect(result.error?.code).toBe("INVALID_EVENT");
  });

  test("requires accepted write decisions to include a proposal id", () => {
    const result = validateEventEnvelope({ event: "write_decision", taskId: "task-1", accepted: true });

    expect(result.ok).toBe(false);
    expect(result.error?.code).toBe("INVALID_EVENT");
  });

  test("rejects malformed tool call and tool result envelopes", () => {
    const badCall = validateEventEnvelope({
      event: "tool_call",
      taskId: "task-1",
      callId: "call-1",
      tool: "search_notes",
      arguments: "query=notes"
    });
    const badResult = validateEventEnvelope({
      event: "tool_result",
      taskId: "task-1",
      callId: "call-1",
      ok: false
    });

    expect(badCall.ok).toBe(false);
    expect(badCall.error?.code).toBe("INVALID_EVENT");
    expect(badResult.ok).toBe(false);
    expect(badResult.error?.code).toBe("INVALID_EVENT");
  });

  test("creates searchable structured errors", () => {
    const error = createKnoMateError("WRITE_REJECTED", "用户拒绝写回");

    expect(error.code).toBe("WRITE_REJECTED");
    expect(error.message).toBe("用户拒绝写回");
  });

  test("marks completed task states as terminal", () => {
    expect(isTerminalTaskStatus("completed")).toBe(true);
    expect(isTerminalTaskStatus("failed")).toBe(true);
    expect(isTerminalTaskStatus("searching_notes")).toBe(false);
  });
});
