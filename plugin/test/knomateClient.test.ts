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
});
