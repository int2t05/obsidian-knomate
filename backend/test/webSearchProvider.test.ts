import { describe, expect, test } from "vitest";
import { createDisabledWebSearchProvider, createMockWebSearchProvider, createTavilyWebSearchProvider } from "../src/tools/webSearchProvider";

describe("WebSearchProvider", () => {
  test("disabled provider returns a structured disabled error", async () => {
    const provider = createDisabledWebSearchProvider();

    const result = await provider.search("最新 Obsidian 插件");

    expect(result.ok).toBe(false);
    expect(result.error?.code).toBe("WEB_SEARCH_DISABLED");
  });

  test("mock provider returns URL-backed results", async () => {
    const provider = createMockWebSearchProvider();

    const result = await provider.search("KnoMate");

    expect(result.ok).toBe(true);
    expect(result.results[0]?.url).toMatch(/^https:\/\//);
  });

  test("Tavily provider maps search results with URLs", async () => {
    const requests: Array<{ url: string; init: RequestInit }> = [];
    const provider = createTavilyWebSearchProvider({
      apiKey: "tavily-key",
      fetch: async (url, init) => {
        requests.push({ url: String(url), init: init ?? {} });
        return new Response(JSON.stringify({
          results: [
            { title: "KnoMate", url: "https://example.com/knomate", content: "Agent notes" }
          ]
        }), { status: 200, headers: { "content-type": "application/json" } });
      }
    });

    const result = await provider.search("KnoMate", 1);

    expect(result.ok).toBe(true);
    expect(result.results[0]).toEqual({
      title: "KnoMate",
      url: "https://example.com/knomate",
      snippet: "Agent notes"
    });
    expect(requests[0]?.url).toBe("https://api.tavily.com/search");
    expect(JSON.parse(String(requests[0]?.init.body))).toMatchObject({ query: "KnoMate", max_results: 1 });
    expect((requests[0]?.init.headers as Record<string, string>).Authorization).toBe("Bearer tavily-key");
  });
});
