import { describe, expect, test } from "vitest";
import { createKeywordIndex } from "../src/indexing/KeywordIndex";

describe("KeywordIndex", () => {
  test("finds chunks by title, tag and body keywords", () => {
    const index = createKeywordIndex();
    index.addChunk({
      chunkId: "chunk-1",
      path: "Philosophy/Cave.md",
      title: "洞穴比喻",
      heading: "认识论",
      tags: ["philosophy"],
      content: "柏拉图用影子解释知识来源"
    });

    expect(index.search("影子", 3)[0]?.path).toBe("Philosophy/Cave.md");
    expect(index.search("philosophy", 3)[0]?.title).toBe("洞穴比喻");
  });

  test("ignores short words and pure numbers", () => {
    const index = createKeywordIndex();
    index.addChunk({
      chunkId: "chunk-1",
      path: "A.md",
      title: "A",
      heading: "A",
      tags: [],
      content: "1 a meaningful"
    });

    expect(index.search("1", 3)).toEqual([]);
    expect(index.search("meaningful", 3)).toHaveLength(1);
  });

  test("adds chunks in batches", () => {
    const index = createKeywordIndex();
    index.addChunks([
      {
        chunkId: "chunk-1",
        path: "A.md",
        title: "Alpha",
        heading: "Intro",
        tags: [],
        content: "local agent"
      },
      {
        chunkId: "chunk-2",
        path: "B.md",
        title: "Beta",
        heading: "Intro",
        tags: [],
        content: "vault search"
      }
    ]);

    expect(index.search("vault", 3)[0]?.path).toBe("B.md");
  });
});
