/**
 * 文件功能：通过 OpenAI-compatible API 生成文本向量。
 * 边界说明：调用用户配置的 OpenAI 兼容地址，API key 仅通过请求头传递，不进入日志。
 */

import { createKnoMateError, joinUrl } from "@knomate/shared";
import type { EmbeddingProvider } from "./EmbeddingProvider";

export type OpenAIEmbeddingProviderConfig = {
  baseUrl: string;
  apiKey: string;
  model: string;
  dimensions: number;
  fetch?: typeof fetch;
};

/**
 * OpenAI 兼容 embedding Provider，支持 OpenAI、DeepSeek 等兼容接口。
 */
export class OpenAIEmbeddingProvider implements EmbeddingProvider {
  readonly name = "openai-compatible";
  readonly dimensions: number;

  constructor(private readonly config: OpenAIEmbeddingProviderConfig) {
    this.dimensions = config.dimensions;
  }

  /**
   * 并发调用 OpenAI 兼容 embedding 接口，返回与输入顺序一致的向量。
   * @param texts 待生成向量的文本列表
   * @returns 向量数组
   */
  async embedTexts(texts: string[]): Promise<number[][]> {
    return Promise.all(texts.map((text) => this.embedText(text)));
  }

  private async embedText(text: string): Promise<number[]> {
    const requestHeaders: Record<string, string> = {
      "content-type": "application/json"
    };
    if (this.config.apiKey) {
      requestHeaders["authorization"] = `Bearer ${this.config.apiKey}`;
    }

    const response = await (this.config.fetch ?? fetch)(joinUrl(this.config.baseUrl, "/embeddings"), {
      method: "POST",
      headers: requestHeaders,
      body: JSON.stringify({ model: this.config.model, input: text })
    });
    const body = await parseOpenAIEmbeddingResponse(response);

    if (!response.ok || !Array.isArray(body.data?.[0]?.embedding)) {
      throw createKnoMateError(
        "EMBEDDING_REQUEST_FAILED",
        body.error?.message ?? `OpenAI embedding failed with status ${response.status}`
      );
    }
    const embedding = body.data[0].embedding;
    if (embedding.length !== this.dimensions) {
      throw createKnoMateError(
        "EMBEDDING_REQUEST_FAILED",
        `OpenAI embedding dimension mismatch: expected ${this.dimensions}, got ${embedding.length}`
      );
    }
    return embedding;
  }
}

type OpenAIEmbeddingResponse = {
  data?: Array<{ embedding?: number[] }>;
  error?: { message?: string };
};

async function parseOpenAIEmbeddingResponse(response: Response): Promise<OpenAIEmbeddingResponse> {
  try {
    return (await response.json()) as OpenAIEmbeddingResponse;
  } catch {
    return { error: { message: `OpenAI embedding failed with status ${response.status}` } };
  }
}
