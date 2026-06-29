import { describe, expect, test } from "vitest";
import { createChatState, reduceChatEvent } from "../src/chat/chatState";

describe("chatState", () => {
  test("adds user messages and streams assistant deltas", () => {
    let state = createChatState();

    state = reduceChatEvent(state, { event: "user_message", content: "补全当前笔记" });
    state = reduceChatEvent(state, { event: "delta", content: "正在" });
    state = reduceChatEvent(state, { event: "delta", content: "检索" });
    state = reduceChatEvent(state, { event: "message", content: "完成" });

    expect(state.messages.map((message) => message.content)).toEqual(["补全当前笔记", "完成"]);
    expect(state.streamingContent).toBe("");
  });

  test("updates task status and records errors", () => {
    let state = createChatState();

    state = reduceChatEvent(state, { event: "task_status", status: "searching_notes" });
    state = reduceChatEvent(state, { event: "error", error: { code: "MODEL_TIMEOUT", message: "模型超时" } });

    expect(state.status).toBe("searching_notes");
    expect(state.lastError?.message).toBe("模型超时");
  });
});
