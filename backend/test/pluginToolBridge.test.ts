import { describe, expect, test } from "vitest";
import { createPluginToolBridge } from "../src/tools/pluginToolBridge";

describe("pluginToolBridge", () => {
  test("matches tool results by callId", async () => {
    const sentCalls: string[] = [];
    const bridge = createPluginToolBridge({
      timeoutMs: 200,
      sendToolCall: async (call) => {
        sentCalls.push(call.callId);
        queueMicrotask(() => bridge.resolveToolResult({
          taskId: call.taskId,
          callId: call.callId,
          ok: true,
          result: { title: "当前笔记" }
        }));
      }
    });

    const result = await bridge.requestPluginTool({
      taskId: "task-1",
      callId: "call-1",
      tool: "read_current_note",
      arguments: {}
    });

    expect(sentCalls).toEqual(["call-1"]);
    expect(result.ok).toBe(true);
    expect(result.result).toEqual({ title: "当前笔记" });
  });
});
