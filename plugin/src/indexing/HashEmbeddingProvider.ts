/**
 * 文件功能：提供确定性的 Hash embedding 测试实现。
 * 边界说明：这是骨架和测试实现，不代表最终语义模型效果。
 */

import type { EmbeddingProvider } from "./EmbeddingProvider";

/**
 * 创建稳定的 Hash embedding Provider。
 * @param dimensions 向量维度
 * @returns 可复现的 embedding Provider
 */
export function createHashEmbeddingProvider(dimensions = 16): EmbeddingProvider {
  return {
    name: "hash",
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
