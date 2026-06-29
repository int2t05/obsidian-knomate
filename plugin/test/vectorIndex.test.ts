import { describe, expect, test } from "vitest";
import { createHashEmbeddingProvider } from "../src/indexing/HashEmbeddingProvider";
import { createVectorIndex } from "../src/indexing/VectorIndex";

describe("VectorIndex", () => {
  test("hash embeddings are stable for the same text", async () => {
    const provider = createHashEmbeddingProvider(8);

    const [first, second] = await provider.embedTexts(["同一文本", "同一文本"]);

    expect(first).toEqual(second);
  });

  test("returns top-k similar chunks", async () => {
    const provider = createHashEmbeddingProvider(8);
    const index = createVectorIndex(provider);
    await index.addChunk({ chunkId: "cave", path: "Cave.md", title: "洞穴", content: "柏拉图 影子 知识" });
    await index.addChunk({ chunkId: "recipe", path: "Food.md", title: "食谱", content: "番茄 鸡蛋 面" });

    const results = await index.search("柏拉图 知识", 1);

    expect(results).toHaveLength(1);
    expect(results[0]?.path).toBe("Cave.md");
  });
});
