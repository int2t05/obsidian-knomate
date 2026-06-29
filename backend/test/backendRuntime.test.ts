import { describe, expect, test } from "vitest";
import { createBackendRuntime } from "../src/backendRuntime";
import type { AgentProvider, ProviderRequest, ProviderResponse } from "../src/providers/Provider";

class ToolCallingProvider implements AgentProvider {
  readonly name = "tool-calling";
  private calls = 0;

  async chat(_request: ProviderRequest): Promise<ProviderResponse> {
    this.calls += 1;
    if (this.calls === 1) {
      return {
        type: "tool_calls",
        toolCalls: [{ callId: "call-1", tool: "web_search", arguments: { query: "KnoMate", limit: 1 } }]
      };
    }
    return { type: "final", content: "Done with https://example.com" };
  }
}

describe("backendRuntime", () => {
  test("builds an agent runner with registered web search handler", async () => {
    const runtime = createBackendRuntime({
      provider: new ToolCallingProvider(),
      webSearchProvider: {
        name: "test",
        async search(query) {
          return { ok: true, results: [{ title: query, url: "https://example.com" }] };
        }
      },
      maxToolLoops: 3
    });

    const result = await runtime.runner.run({ taskId: "task-1", messages: [{ role: "user", content: "research" }] });

    expect(result.ok).toBe(true);
    expect(result.toolResults[0]).toMatchObject({
      ok: true,
      result: { results: [{ title: "KnoMate", url: "https://example.com" }] }
    });
  });
});
