import { describe, expect, test } from "vitest";
import { createDisabledWebSearchProvider, createMockWebSearchProvider } from "../src/tools/webSearchProvider";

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
});
