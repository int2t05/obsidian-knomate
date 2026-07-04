import { describe, expect, test } from "vitest";
import { AgentLoop } from "../src/agent/AgentLoop";
import type { AgentRunner, AgentRunnerRequest, AgentRunnerResult } from "../src/agent/AgentRunner";
import type { ChatMessage } from "../src/providers/Provider";

describe("AgentLoop", () => {
  test("prepends system prompt before history and user message", async () => {
    const requests: AgentRunnerRequest[] = [];
    const runner: AgentRunner = {
      async run(request): Promise<AgentRunnerResult> {
        requests.push(request);
        return { ok: true, content: `reply ${requests.length}`, toolResults: [] };
      }
    };
    const loop = new AgentLoop(runner, {
      onStatus() { return undefined; },
      onMessage() { return undefined; }
    });

    // 模拟插件端传来的历史消息（不含 system）
    const history: ChatMessage[] = [
      { role: "user", content: "first" },
      { role: "assistant", content: "reply 1" }
    ];
    await loop.runUserMessage("second", "task-1", history);

    const messages = requests[0]?.messages ?? [];
    expect(messages[0]?.role).toBe("system");
    expect(messages[1]).toEqual({ role: "user", content: "first" });
    expect(messages[2]).toEqual({ role: "assistant", content: "reply 1" });
    expect(messages[3]).toEqual({ role: "user", content: "second" });
  });

  test("skips duplicate system prompt when history already contains one", async () => {
    const requests: AgentRunnerRequest[] = [];
    const runner: AgentRunner = {
      async run(request): Promise<AgentRunnerResult> {
        requests.push(request);
        return { ok: true, content: "hello back", toolResults: [] };
      }
    };
    const loop = new AgentLoop(runner, {
      onStatus() { return undefined; },
      onMessage() { return undefined; }
    });

    // history 已含 system → 不再注入第二个
    const history: ChatMessage[] = [
      { role: "system", content: "custom" },
      { role: "user", content: "hi" }
    ];
    await loop.runUserMessage("hello", "task-2", history);

    const messages = requests[0]?.messages ?? [];
    // 只有一个 system，来自 history
    expect(messages.filter((m) => m.role === "system").length).toBe(1);
    expect(messages[0]).toEqual({ role: "system", content: "custom" });
    expect(messages[1]).toEqual({ role: "user", content: "hi" });
    expect(messages[2]).toEqual({ role: "user", content: "hello" });
  });

  test("injects system prompt for new sessions with empty history", async () => {
    const requests: AgentRunnerRequest[] = [];
    const runner: AgentRunner = {
      async run(request): Promise<AgentRunnerResult> {
        requests.push(request);
        return { ok: true, content: "hello back", toolResults: [] };
      }
    };
    const loop = new AgentLoop(runner, {
      onStatus() { return undefined; },
      onMessage() { return undefined; }
    });

    await loop.runUserMessage("hello");

    const messages = requests[0]?.messages ?? [];
    expect(messages[0]?.role).toBe("system");
    expect(messages[1]).toEqual({ role: "user", content: "hello" });
  });
});
