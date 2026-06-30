import { describe, expect, test } from "vitest";
import { createKnoMateViewModel } from "../src/views/KnoMateViewModel";

describe("KnoMateViewModel", () => {
  test("submits non-empty user messages through the sender", async () => {
    const sent: string[] = [];
    const model = createKnoMateViewModel({
      sendUserMessage(content) {
        sent.push(content);
      }
    });

    await model.submitMessage("  search my notes  ");

    expect(sent).toEqual(["search my notes"]);
    // 聊天状态由 KnoMateClient 管理，ViewModel 只转发操作
  });

  test("ignores empty user messages", async () => {
    const sent: string[] = [];
    const model = createKnoMateViewModel({
      sendUserMessage(content) {
        sent.push(content);
      }
    });

    await model.submitMessage("   ");

    expect(sent).toEqual([]);
    expect(model.chat.messages).toEqual([]);
  });

  test("does not throw when sending fails", async () => {
    const model = createKnoMateViewModel({
      async sendUserMessage() {
        throw { code: "WEBSOCKET_DISCONNECTED", message: "WebSocket is not connected" };
      }
    });

    // ViewModel 捕获发送错误，不向上层抛出
    await expect(model.submitMessage("hello")).resolves.toBeUndefined();
  });

  test("refreshes chat state after sending through a transport-backed action", async () => {
    let chat = modelState();
    const model = createKnoMateViewModel({
      async sendUserMessage() {
        chat = {
          ...chat,
          messages: [...chat.messages, { role: "assistant", content: "后端回复" }]
        };
      },
      getChatState: () => chat
    });

    await model.submitMessage("hello");

    expect(model.chat.messages.at(-1)).toEqual({ role: "assistant", content: "后端回复" });
  });

  test("forwards write preview decisions to actions", async () => {
    const decisions: string[] = [];
    const model = createKnoMateViewModel({
      getPendingWritePreview: () => ({
        taskId: "task-1",
        preview: {
          proposalId: "proposal-1",
          operation: "create_note",
          targetPath: "Inbox/New.md",
          content: "# New",
          summary: "New",
          sources: []
        }
      }),
      acceptWritePreview(taskId) {
        decisions.push(`accept:${taskId}`);
      },
      rejectWritePreview(taskId) {
        decisions.push(`reject:${taskId}`);
      }
    });

    await model.acceptWritePreview("task-1");
    await model.rejectWritePreview("task-1");

    expect(model.pendingWritePreview?.preview.proposalId).toBe("proposal-1");
    expect(decisions).toEqual(["accept:task-1", "reject:task-1"]);
  });
});

function modelState() {
  return {
    messages: [],
    streamingContent: "",
    status: "idle" as const
  };
}
