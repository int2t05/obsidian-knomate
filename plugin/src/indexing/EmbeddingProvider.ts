/**
 * 文件功能：定义向量索引使用的 embedding Provider 接口。
 * 边界说明：MVP 骨架只定义接口，真实模型接入必须保持本地优先。
 */

export type EmbeddingProvider = {
  readonly name: string;
  readonly dimensions: number;
  embedTexts(texts: string[]): Promise<number[][]>;
};
