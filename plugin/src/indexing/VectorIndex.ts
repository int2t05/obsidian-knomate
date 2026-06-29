/**
 * 文件功能：维护可替换 embedding Provider 的向量检索索引。
 * 边界说明：当前只存储本地内存索引，后续持久化由 IndexStore 负责。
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
  // TODO: 接入 IndexStore 持久化向量条目，并在文件 modify/delete/rename 时更新或移除对应 chunk。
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

function cosineSimilarity(a: number[], b: number[]): number {
  const length = Math.min(a.length, b.length);
  let sum = 0;
  for (let index = 0; index < length; index += 1) {
    sum += (a[index] ?? 0) * (b[index] ?? 0);
  }
  return sum;
}
