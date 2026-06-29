/**
 * 文件功能：通过本地 Ollama 生成文本向量。
 * 边界说明：该 Provider 只调用用户配置的本机 Ollama 地址，不上传完整 Vault。
 */

import { createKnoMateError } from "@knomate/shared";
import type { EmbeddingProvider } from "./EmbeddingProvider";

export type OllamaEmbeddingProviderConfig = {
  baseUrl: string;
  model: string;
  dimensions: number;
  fetch?: typeof fetch;
};

export class OllamaEmbeddingProvider implements EmbeddingProvider {
  readonly name = "ollama";
  readonly dimensions: number;

  constructor(private readonly config: OllamaEmbeddingProviderConfig) {
    this.dimensions = config.dimensions;
  }

  /**
   * 逐条调用 Ollama embedding 接口，返回与输入顺序一致的向量。
   * @param texts 待生成向量的文本列表
   * @returns 向量数组
   */
  async embedTexts(texts: string[]): Promise<number[][]> {
    const vectors: number[][] = [];

    for (const text of texts) {
      const response = await (this.config.fetch ?? fetch)(joinUrl(this.config.baseUrl, "/api/embeddings"), {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ model: this.config.model, prompt: text })
      });
      const body = (await response.json()) as { embedding?: number[]; error?: string };
      if (!response.ok || !Array.isArray(body.embedding)) {
        throw createKnoMateError("EMBEDDING_REQUEST_FAILED", body.error ?? `Ollama embedding failed with status ${response.status}`);
      }
      if (body.embedding.length !== this.dimensions) {
        throw createKnoMateError("EMBEDDING_REQUEST_FAILED", `Ollama embedding dimension mismatch: expected ${this.dimensions}, got ${body.embedding.length}`);
      }
      vectors.push(body.embedding);
    }

    return vectors;
  }
}

function joinUrl(baseUrl: string, path: string): string {
  return `${baseUrl.replace(/\/+$/, "")}${path}`;
}
