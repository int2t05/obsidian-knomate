/**
 * 文件功能：维护插件内关键词倒排索引。
 * 边界说明：索引只存储本地片段元数据，不上传到外部服务。
 * 参考 obsidian-umbra 的 keyword_linker 停用词与 CamelCase/下划线归一化思路。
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

/** 高频停用词，过滤无检索价值的 token。参考 umbra 的 keyword linker 过滤思路。 */
const STOPWORDS = new Set([
  "the", "a", "an", "is", "are", "was", "were", "be", "been", "being",
  "have", "has", "had", "do", "does", "did", "will", "would", "could",
  "should", "may", "might", "can", "shall", "to", "of", "in", "for",
  "on", "with", "at", "by", "from", "as", "into", "through", "during",
  "before", "after", "above", "below", "between", "and", "but", "or",
  "nor", "not", "so", "yet", "both", "either", "neither", "each", "every",
  "all", "any", "few", "more", "most", "other", "some", "such", "no",
  "only", "own", "same", "than", "too", "very", "just", "because",
  "about", "also", "this", "that", "these", "those", "it", "its",
  "he", "she", "they", "them", "their", "we", "you", "i", "me", "my",
  "your", "his", "her", "our", "who", "whom", "which", "what", "when",
  "where", "how", "if", "then", "else", "here", "there"
]);

/** 中文单字停用词 */
const CJK_STOPWORDS = new Set([
  "的", "了", "在", "是", "我", "有", "和", "就", "不", "人", "都", "一",
  "一个", "上", "也", "很", "到", "说", "要", "去", "你", "会", "着",
  "没有", "看", "好", "自己", "这", "他", "她", "它", "们", "那", "些",
  "所", "为", "因为", "所以", "但是", "然而", "虽然", "可以", "还是",
  "这个", "那个", "什么", "怎么", "如果", "的话", "而且", "并且", "或"
]);

/**
 * 创建关键词索引。
 * @returns 可新增片段并搜索的索引对象
 */
export function createKeywordIndex(): KeywordIndex {
  const chunks = new Map<string, MarkdownChunk>();
  const inverted = new Map<string, Set<string>>();
  /** 记录每个 token 在多少个 chunk 中出现，用于 IDF 加权 */
  const docFrequency = new Map<string, number>();

  function addChunk(chunk: MarkdownChunk): void {
    chunks.set(chunk.chunkId, chunk);
    const tokens = tokenize([chunk.path, chunk.title, chunk.heading, chunk.content, ...chunk.tags].join(" "));
    const uniqueTokens = new Set(tokens);
    for (const token of uniqueTokens) {
      const ids = inverted.get(token) ?? new Set<string>();
      ids.add(chunk.chunkId);
      inverted.set(token, ids);
      docFrequency.set(token, (docFrequency.get(token) ?? 0) + 1);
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
      const totalDocs = chunks.size || 1;
      const scores = new Map<string, number>();
      const queryTokens = tokenize(query);

      for (const token of queryTokens) {
        const ids = inverted.get(token);
        if (!ids) {
          continue;
        }
        const df = docFrequency.get(token) ?? ids.size;
        const idf = Math.log(1 + totalDocs / df);
        for (const id of ids) {
          scores.set(id, (scores.get(id) ?? 0) + idf);
        }
      }

      return Array.from(scores.entries())
        .sort((a, b) => b[1] - a[1])
        .slice(0, topK)
        .flatMap(([id, score]) => {
          const chunk = chunks.get(id);
          if (!chunk) {
            return [];
          }
          const snippet = extractSnippet(chunk.content, queryTokens, 160);
          return [{ ...chunk, score, snippet }];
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
  return Array.from(
    new Set(rawTokens.flatMap(expandToken).filter(isUsefulToken))
  );
}

function isUsefulToken(token: string): boolean {
  if (token.length <= 1 && !/[^\x00-\x7F]/.test(token)) {
    return false;
  }
  if (/^\d+$/.test(token)) {
    return false;
  }
  if (STOPWORDS.has(token)) {
    return false;
  }
  if (CJK_STOPWORDS.has(token)) {
    return false;
  }
  return true;
}

function expandToken(token: string): string[] {
  if (!/\p{Script=Han}/u.test(token)) {
    return [token];
  }
  const chars = Array.from(token);
  const bigrams = chars.slice(0, -1).map((char, index) => `${char}${chars[index + 1]}`);
  return [token, ...bigrams];
}

/** 提取匹配查询词附近的文本片段 */
function extractSnippet(content: string, queryTokens: string[], maxLength: number): string {
  const lower = content.toLowerCase();
  let bestStart = 0;
  let bestScore = 0;

  for (const token of queryTokens) {
    let pos = 0;
    while ((pos = lower.indexOf(token.toLowerCase(), pos)) !== -1) {
      const windowStart = Math.max(0, pos - Math.floor(maxLength / 2));
      const windowEnd = Math.min(content.length, windowStart + maxLength);
      const snippet = content.slice(windowStart, windowEnd);
      let score = 0;
      for (const qt of queryTokens) {
        let sp = 0;
        while ((sp = snippet.toLowerCase().indexOf(qt.toLowerCase(), sp)) !== -1) {
          score += 1;
          sp += qt.length;
        }
      }
      if (score > bestScore) {
        bestScore = score;
        bestStart = windowStart;
      }
      pos += token.length;
    }
  }

  const start = bestStart;
  const end = Math.min(content.length, start + maxLength);
  const prefix = start > 0 ? "…" : "";
  const suffix = end < content.length ? "…" : "";
  return prefix + content.slice(start, end).replace(/\n/g, " ") + suffix;
}
