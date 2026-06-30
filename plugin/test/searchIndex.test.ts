import { describe, expect, test } from "vitest";
import { searchCombinedIndex } from "../src/indexing/searchIndex";
import type { KeywordSearchResult } from "../src/indexing/KeywordIndex";
import type { VectorSearchResult } from "../src/indexing/VectorIndex";

describe("searchCombinedIndex", () => {
  test("merges keyword and vector results with path and heading de-duplication", async () => {
    const keywordResults: KeywordSearchResult[] = [
      {
        chunkId: "a",
        path: "A.md",
        title: "A",
        heading: "Intro",
        tags: [],
        content: "keyword content",
        snippet: "keyword content",
        score: 2
      }
    ];
    const vectorResults: VectorSearchResult[] = [
      { chunkId: "a-vector", path: "A.md", title: "A", heading: "Intro", content: "vector duplicate", score: 0.9 },
      { chunkId: "b", path: "B.md", title: "B", heading: "Other", content: "vector content", score: 0.8 }
    ];

    const results = await searchCombinedIndex({
      query: "agent notes",
      topK: 5,
      keywordSearch: () => keywordResults,
      vectorSearch: async () => vectorResults
    });

    expect(results.map((result) => result.path)).toEqual(["A.md", "B.md"]);
    expect(results[0]).toMatchObject({ sourceType: "keyword+vector", heading: "Intro" });
  });

  test("runs keyword and vector searches in parallel", async () => {
    const start = Date.now();
    await searchCombinedIndex({
      query: "agent notes",
      topK: 5,
      keywordSearch: async () => {
        await new Promise((resolve) => setTimeout(resolve, 60));
        return [];
      },
      vectorSearch: async () => {
        await new Promise((resolve) => setTimeout(resolve, 60));
        return [];
      }
    });

    expect(Date.now() - start).toBeLessThan(115);
  });
});
