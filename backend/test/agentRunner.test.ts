import { describe, expect, test } from "vitest";
import { createAgentRunner } from "../src/agent/AgentRunner";
import { createToolRegistry } from "../src/tools/ToolRegistry";
import type { AgentProvider, ProviderRequest, ProviderResponse } from "../src/providers/Provider";

class SequenceProvider implements AgentProvider {
  readonly name = "sequence";
  private index = 0;

  constructor(private readonly responses: ProviderResponse[]) {}

  async chat(_request: ProviderRequest): Promise<ProviderResponse> {
    const response = this.responses[this.index];
    this.index += 1;
    if (!response) {
      return { type: "final", content: "没有更多响应" };
    }
    return response;
  }
}

class ThrowingProvider implements AgentProvider {
  readonly name = "throwing";

  async chat(): Promise<ProviderResponse> {
    throw new Error("network failed");
  }
}

describe("AgentRunner", () => {
  test("returns final provider content without tool calls", async () => {
    const runner = createAgentRunner({
      provider: new SequenceProvider([{ type: "final", content: "完成" }]),
      toolRegistry: createToolRegistry(),
      maxToolLoops: 3
    });

    const result = await runner.run({ messages: [{ role: "user", content: "整理笔记" }] });

    expect(result.ok).toBe(true);
    expect(result.content).toBe("完成");
  });

  test("executes backend tool calls and continues to final content", async () => {
    const registry = createToolRegistry();
    registry.registerBackendHandler("web_search", async (args) => ({
      results: [{ title: args.query, url: "https://example.com" }]
    }));
    const runner = createAgentRunner({
      provider: new SequenceProvider([
        {
          type: "tool_calls",
          toolCalls: [{ callId: "call-1", tool: "web_search", arguments: { query: "KnoMate" } }]
        },
        { type: "final", content: "已引用 https://example.com" }
      ]),
      toolRegistry: registry,
      maxToolLoops: 3
    });

    const result = await runner.run({ messages: [{ role: "user", content: "研究 KnoMate" }] });

    expect(result.ok).toBe(true);
    expect(result.toolResults).toHaveLength(1);
    expect(result.content).toBe("已引用 https://example.com");
  });

  test("stops with a structured error when tool loops exceed the limit", async () => {
    const runner = createAgentRunner({
      provider: new SequenceProvider([
        { type: "tool_calls", toolCalls: [{ callId: "1", tool: "web_search", arguments: { query: "a" } }] },
        { type: "tool_calls", toolCalls: [{ callId: "2", tool: "web_search", arguments: { query: "b" } }] }
      ]),
      toolRegistry: createToolRegistry(),
      maxToolLoops: 1
    });

    const result = await runner.run({ messages: [{ role: "user", content: "循环" }] });

    expect(result.ok).toBe(false);
    expect(result.error?.code).toBe("TOOL_LOOP_LIMIT_EXCEEDED");
  });

  test("returns a structured model error when provider throws", async () => {
    const runner = createAgentRunner({
      provider: new ThrowingProvider(),
      toolRegistry: createToolRegistry(),
      maxToolLoops: 3
    });

    const result = await runner.run({ messages: [{ role: "user", content: "hello" }] });

    expect(result.ok).toBe(false);
    expect(result.error?.code).toBe("MODEL_REQUEST_FAILED");
  });

  test("rejects empty final provider content", async () => {
    const runner = createAgentRunner({
      provider: new SequenceProvider([{ type: "final", content: "   " }]),
      toolRegistry: createToolRegistry(),
      maxToolLoops: 3
    });

    const result = await runner.run({ messages: [{ role: "user", content: "hello" }] });

    expect(result.ok).toBe(false);
    expect(result.error?.code).toBe("MODEL_REQUEST_FAILED");
  });

  test("rejects empty tool call responses", async () => {
    const runner = createAgentRunner({
      provider: new SequenceProvider([{ type: "tool_calls", toolCalls: [] }]),
      toolRegistry: createToolRegistry(),
      maxToolLoops: 3
    });

    const result = await runner.run({ messages: [{ role: "user", content: "hello" }] });

    expect(result.ok).toBe(false);
    expect(result.error?.code).toBe("MODEL_REQUEST_FAILED");
  });

  test("executes multiple tool calls in parallel", async () => {
    const registry = createToolRegistry();
    registry.registerBackendHandler("web_search", async () => {
      await new Promise((resolve) => setTimeout(resolve, 60));
      return { results: [] };
    });
    const runner = createAgentRunner({
      provider: new SequenceProvider([
        {
          type: "tool_calls",
          toolCalls: [
            { callId: "call-1", tool: "web_search", arguments: { query: "a" } },
            { callId: "call-2", tool: "web_search", arguments: { query: "b" } }
          ]
        },
        { type: "final", content: "done" }
      ]),
      toolRegistry: registry,
      maxToolLoops: 3
    });

    const start = Date.now();
    const result = await runner.run({ messages: [{ role: "user", content: "hello" }] });
    const elapsedMs = Date.now() - start;

    expect(result.ok).toBe(true);
    expect(result.toolResults).toHaveLength(2);
    expect(elapsedMs).toBeLessThan(110);
  });
});
