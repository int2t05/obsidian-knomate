import { describe, expect, test } from "vitest";
import { AgentLoop } from "../src/agent/AgentLoop";
import { SessionStore } from "../src/agent/SessionStore";
import type { AgentRunner, AgentRunnerRequest, AgentRunnerResult } from "../src/agent/AgentRunner";

describe("AgentLoop", () => {
  test("loads and stores session messages across turns", async () => {
    const requests: AgentRunnerRequest[] = [];
    const runner: AgentRunner = {
      async run(request): Promise<AgentRunnerResult> {
        requests.push(request);
        return { ok: true, content: `reply ${requests.length}`, toolResults: [] };
      }
    };
    const loop = new AgentLoop(
      runner,
      {
        onStatus() {
          return undefined;
        },
        onMessage() {
          return undefined;
        }
      },
      new SessionStore()
    );

    await loop.runUserMessage("first", "session-1");
    await loop.runUserMessage("second", "session-1");

    expect(requests[1]?.messages).toEqual([
      { role: "user", content: "first" },
      { role: "assistant", content: "reply 1" },
      { role: "user", content: "second" }
    ]);
  });
});
