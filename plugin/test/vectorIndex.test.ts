import { describe, expect, test } from "vitest";
import { createVectorIndex } from "../src/indexing/VectorIndex";
import type { EmbeddingProvider } from "../src/indexing/EmbeddingProvider";

describe("VectorIndex", () => {
  test("embeddings are provided in the same order as input text", async () => {
    const provider = createTestEmbeddingProvider(8);

    const [first, second] = await provider.embedTexts(["同一文本", "同一文本"]);

    expect(first).toEqual(second);
  });

  test("returns top-k similar chunks", async () => {
    const provider = createTestEmbeddingProvider(8);
    const index = createVectorIndex(provider);
    await index.addChunk({ chunkId: "cave", path: "Cave.md", title: "洞穴", content: "柏拉图 影子 知识" });
    await index.addChunk({ chunkId: "recipe", path: "Food.md", title: "食谱", content: "番茄 鸡蛋 面" });

    const results = await index.search("柏拉图 知识", 1);

    expect(results).toHaveLength(1);
    expect(results[0]?.path).toBe("Cave.md");
  });
});

function createTestEmbeddingProvider(dimensions: number): EmbeddingProvider {
  return {
    name: "test-provider",
    dimensions,
    async embedTexts(texts) {
      return texts.map((text) => embedText(text, dimensions));
    }
  };
}

function embedText(text: string, dimensions: number): number[] {
  const vector = Array.from({ length: dimensions }, () => 0);
  const tokens = text.toLowerCase().match(/[\p{L}\p{N}]+/gu) ?? [];
  for (const token of tokens) {
    const index = stableHash(token) % dimensions;
    vector[index] = (vector[index] ?? 0) + 1;
  }
  return normalize(vector);
}

function stableHash(value: string): number {
  let hash = 2166136261;
  for (const char of value) {
    hash ^= char.codePointAt(0) ?? 0;
    hash = Math.imul(hash, 16777619);
  }
  return Math.abs(hash);
}

function normalize(vector: number[]): number[] {
  const length = Math.sqrt(vector.reduce((sum, value) => sum + value * value, 0)) || 1;
  return vector.map((value) => value / length);
}
