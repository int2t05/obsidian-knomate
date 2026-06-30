/**
 * 文件功能：维护可替换 embedding Provider 的向量检索索引。
 * 边界说明：当前只存储本地内存索引，不接触 Vault 文件系统。
 */

import type { EmbeddingProvider } from "./EmbeddingProvider";

export type VectorChunk = {
  chunkId: string;
  path: string;
  title: string;
  content: string;
};

export type VectorSearchResult = VectorChunk & {
  score: number;
};

export type VectorIndex = {
  addChunk(chunk: VectorChunk): Promise<void>;
  search(query: string, topK: number): Promise<VectorSearchResult[]>;
};

/**
 * 创建向量索引。
 * @param provider embedding Provider
 * @returns 可新增片段并搜索的向量索引
 */
export function createVectorIndex(provider: EmbeddingProvider): VectorIndex {
  const entries: Array<VectorChunk & { vector: number[] }> = [];

  return {
    async addChunk(chunk) {
      const [vector] = await provider.embedTexts([`${chunk.title} ${chunk.content}`]);
      if (!vector) {
        throw new Error("EmbeddingProvider 未返回向量");
      }
      entries.push({ ...chunk, vector });
    },

    async search(query, topK) {
      const [queryVector] = await provider.embedTexts([query]);
      if (!queryVector) {
        return [];
      }
      return entries
        .map((entry) => ({ ...entry, score: cosineSimilarity(queryVector, entry.vector) }))
        .sort((a, b) => b.score - a.score)
        .slice(0, topK)
        .map(({ vector: _vector, ...entry }) => entry);
    }
  };
}

/**
 * 计算余弦相似度：dot(a, b) / (||a|| * ||b||)。
 * 返回 [-1, 1] 之间的值，零向量返回 0。
 */
function cosineSimilarity(a: number[], b: number[]): number {
  const length = Math.min(a.length, b.length);
  let dot = 0;
  let normA = 0;
  let normB = 0;
  for (let index = 0; index < length; index += 1) {
    const va = a[index] ?? 0;
    const vb = b[index] ?? 0;
    dot += va * vb;
    normA += va * va;
    normB += vb * vb;
  }
  const denominator = Math.sqrt(normA) * Math.sqrt(normB);
  return denominator === 0 ? 0 : dot / denominator;
}
