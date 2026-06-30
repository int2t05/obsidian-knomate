import { describe, expect, test } from "vitest";
import { createToolRegistry } from "../src/tools/ToolRegistry";

describe("ToolRegistry", () => {
  test("rejects unknown tools before execution", async () => {
    const registry = createToolRegistry();

    const result = await registry.execute({
      taskId: "task-1",
      callId: "call-1",
      tool: "missing_tool",
      arguments: {}
    });

    expect(result.ok).toBe(false);
    expect(result.error?.code).toBe("UNKNOWN_TOOL");
  });

  test("rejects invalid arguments before execution", async () => {
    const registry = createToolRegistry();

    const result = await registry.execute({
      taskId: "task-1",
      callId: "call-1",
      tool: "search_notes",
      arguments: { topK: 4 }
    });

    expect(result.ok).toBe(false);
    expect(result.error?.code).toBe("INVALID_TOOL_ARGUMENTS");
  });

  test("executes backend tools with real handler results", async () => {
    const registry = createToolRegistry();
    registry.registerBackendHandler("web_search", async (args) => ({
      results: [{ title: `结果:${args.query}`, url: "https://example.com/source" }]
    }));

    const result = await registry.execute({
      taskId: "task-1",
      callId: "call-1",
      tool: "web_search",
      arguments: { query: "Obsidian 插件" }
    });

    expect(result.ok).toBe(true);
    expect(result.result).toEqual({
      results: [{ title: "结果:Obsidian 插件", url: "https://example.com/source" }]
    });
  });
  test("preserves backend handler error envelopes", async () => {
    const registry = createToolRegistry();
    registry.registerBackendHandler("web_search", async () => ({
      ok: false,
      error: { code: "WEB_SEARCH_DISABLED", message: "disabled" }
    }));

    const result = await registry.execute({
      taskId: "task-1",
      callId: "call-1",
      tool: "web_search",
      arguments: { query: "Obsidian" }
    });

    expect(result).toMatchObject({
      taskId: "task-1",
      callId: "call-1",
      ok: false,
      error: { code: "WEB_SEARCH_DISABLED", message: "disabled" }
    });
  });
});
