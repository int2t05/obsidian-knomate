/**
 * 文件功能：合并关键词索引和向量索引的检索结果。
 * 边界说明：这里只处理本地索引结果排序和去重，不调用模型或外部服务。
 */

import type { KeywordSearchResult } from "./KeywordIndex";
import type { VectorSearchResult } from "./VectorIndex";

export type CombinedSearchResult = {
  path: string;
  title: string;
  heading?: string;
  snippet: string;
  score: number;
  sourceType: "keyword" | "vector" | "keyword+vector";
};

export type CombinedSearchOptions = {
  query: string;
  topK: number;
  keywordSearch(query: string, topK: number): KeywordSearchResult[] | Promise<KeywordSearchResult[]>;
  vectorSearch(query: string, topK: number): Promise<VectorSearchResult[]>;
};

/**
 * 搜索本地组合索引，并按文件路径和标题去重。
 * @param options 查询参数和两个索引的执行函数
 * @returns 合并后的 topK 结果
 */
export async function searchCombinedIndex(options: CombinedSearchOptions): Promise<CombinedSearchResult[]> {
  const byLocation = new Map<string, CombinedSearchResult>();
  const [keywordResults, vectorResults] = await Promise.all([
    options.keywordSearch(options.query, options.topK),
    options.vectorSearch(options.query, options.topK)
  ]);

  for (const result of keywordResults) {
    upsertResult(byLocation, toCombinedResult(result, "keyword"));
  }

  for (const result of vectorResults) {
    upsertResult(byLocation, toCombinedResult(result, "vector"));
  }

  return Array.from(byLocation.values())
    .sort((a, b) => b.score - a.score)
    .slice(0, options.topK);
}

function upsertResult(results: Map<string, CombinedSearchResult>, next: CombinedSearchResult): void {
  const key = `${next.path}#${next.heading ?? ""}`;
  const existing = results.get(key);
  if (!existing) {
    results.set(key, next);
    return;
  }

  results.set(key, {
    ...existing,
    score: existing.score + next.score,
    sourceType: existing.sourceType === next.sourceType ? existing.sourceType : "keyword+vector",
    snippet: existing.snippet || next.snippet
  });
}

function toCombinedResult(
  result: KeywordSearchResult | VectorSearchResult,
  sourceType: "keyword" | "vector"
): CombinedSearchResult {
  const snippet = "snippet" in result ? result.snippet : result.content.slice(0, 160);
  const combined: CombinedSearchResult = {
    path: result.path,
    title: result.title,
    snippet,
    score: result.score,
    sourceType
  };
  if ("heading" in result && typeof result.heading === "string") {
    combined.heading = result.heading;
  }
  return combined;
}
