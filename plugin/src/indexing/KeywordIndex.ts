/**
 * 文件功能：维护插件内关键词倒排索引。
 * 边界说明：索引只存储本地片段元数据，不上传到外部服务。
 */

import type { MarkdownChunk } from "./MarkdownParser";

export type KeywordSearchResult = MarkdownChunk & {
  score: number;
  snippet: string;
};

export type KeywordIndex = {
  addChunk(chunk: MarkdownChunk): void;
  addChunks(chunks: MarkdownChunk[]): void;
  search(query: string, topK: number): KeywordSearchResult[];
};

/**
 * 创建关键词索引。
 * @returns 可新增片段并搜索的索引对象
 */
export function createKeywordIndex(): KeywordIndex {
  const chunks = new Map<string, MarkdownChunk>();
  const inverted = new Map<string, Set<string>>();

  function addChunk(chunk: MarkdownChunk): void {
    chunks.set(chunk.chunkId, chunk);
    for (const token of tokenize([chunk.path, chunk.title, chunk.heading, chunk.content, ...chunk.tags].join(" "))) {
      const ids = inverted.get(token) ?? new Set<string>();
      ids.add(chunk.chunkId);
      inverted.set(token, ids);
    }
  }

  return {
    addChunk,

    addChunks(batch) {
      for (const chunk of batch) {
        addChunk(chunk);
      }
    },

    search(query, topK) {
      const scores = new Map<string, number>();
      for (const token of tokenize(query)) {
        for (const id of inverted.get(token) ?? []) {
          scores.set(id, (scores.get(id) ?? 0) + 1);
        }
      }

      return Array.from(scores.entries())
        .sort((a, b) => b[1] - a[1])
        .slice(0, topK)
        .flatMap(([id, score]) => {
          const chunk = chunks.get(id);
          return chunk ? [{ ...chunk, score, snippet: chunk.content.slice(0, 160) }] : [];
        });
    }
  };
}

function tokenize(text: string): string[] {
  const normalized = text
    .replace(/([a-z])([A-Z])/g, "$1 $2")
    .replace(/[_-]/g, " ")
    .toLowerCase();
  const rawTokens = normalized.match(/[\p{L}\p{N}]+/gu) ?? [];
  return Array.from(new Set(rawTokens.flatMap(expandToken).filter(isUsefulToken)));
}

function isUsefulToken(token: string): boolean {
  return token.length > 1 && !/^\d+$/.test(token);
}

function expandToken(token: string): string[] {
  if (!/\p{Script=Han}/u.test(token)) {
    return [token];
  }

  const chars = Array.from(token);
  const bigrams = chars.slice(0, -1).map((char, index) => `${char}${chars[index + 1]}`);
  return [token, ...bigrams];
}
