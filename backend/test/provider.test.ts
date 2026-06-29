import { describe, expect, test } from "vitest";
import { OllamaProvider } from "../src/providers/OllamaProvider";
import { OpenAICompatibleProvider } from "../src/providers/OpenAICompatibleProvider";

describe("model providers", () => {
  test("OllamaProvider maps final chat content from /api/chat", async () => {
    const requests: Array<{ url: string; init: RequestInit }> = [];
    const provider = new OllamaProvider({
      baseUrl: "http://localhost:11434",
      model: "llama3.1",
      timeoutMs: 1000,
      fetch: async (url, init) => {
        requests.push({ url: String(url), init: init ?? {} });
        return jsonResponse({ message: { content: "done" }, done: true });
      }
    });

    const result = await provider.chat({ messages: [{ role: "user", content: "hello" }] });

    expect(result).toEqual({ type: "final", content: "done", usage: undefined });
    expect(requests[0]?.url).toBe("http://localhost:11434/api/chat");
    expect(JSON.parse(String(requests[0]?.init.body))).toMatchObject({
      model: "llama3.1",
      stream: false,
      messages: [{ role: "user", content: "hello" }]
    });
  });

  test("OllamaProvider maps tool calls from /api/chat", async () => {
    const provider = new OllamaProvider({
      baseUrl: "http://localhost:11434/",
      model: "llama3.1",
      timeoutMs: 1000,
      fetch: async () =>
        jsonResponse({
          message: {
            content: "",
            tool_calls: [
              {
                function: {
                  name: "search_notes",
                  arguments: { query: "local first" }
                }
              }
            ]
          }
        })
    });

    const result = await provider.chat({ messages: [{ role: "user", content: "search" }] });

    expect(result.type).toBe("tool_calls");
    expect(result.type === "tool_calls" ? result.toolCalls[0] : undefined).toMatchObject({
      tool: "search_notes",
      arguments: { query: "local first" }
    });
  });

  test("OpenAICompatibleProvider calls chat completions without leaking the API key in errors", async () => {
    const provider = new OpenAICompatibleProvider({
      baseUrl: "https://api.example.test/v1",
      apiKey: "secret-key",
      model: "model-a",
      timeoutMs: 1000,
      fetch: async () => jsonResponse({ error: { message: "bad key secret-key" } }, 401)
    });

    await expect(provider.chat({ messages: [{ role: "user", content: "hello" }] })).rejects.toThrow("bad key [redacted]");
  });
});

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "content-type": "application/json" }
  });
}
