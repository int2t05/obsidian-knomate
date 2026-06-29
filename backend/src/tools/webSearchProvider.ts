/**
 * 文件功能：定义后端联网搜索 Provider 骨架。
 * 边界说明：联网搜索默认关闭，关闭时不得发出真实外部请求。
 */

import { createKnoMateError, type KnoMateError } from "@knomate/shared";

export type WebSearchResult = {
  title: string;
  url: string;
  snippet?: string;
};

export type WebSearchResponse =
  | {
      ok: true;
      results: WebSearchResult[];
    }
  | {
      ok: false;
      error: KnoMateError;
    };

export type WebSearchProvider = {
  readonly name: string;
  search(query: string, limit?: number): Promise<WebSearchResponse>;
};

/**
 * 创建默认禁用的联网搜索 Provider。
 * @returns 永远不发起外部请求的 Provider
 */
export function createDisabledWebSearchProvider(): WebSearchProvider {
  return {
    name: "disabled",
    async search() {
      return {
        ok: false,
        error: createKnoMateError("WEB_SEARCH_DISABLED", "联网搜索未启用")
      };
    }
  };
}

/**
 * 创建用于本地测试的搜索 Provider。
 * @returns 返回固定 URL 结果的 Provider
 */
export function createMockWebSearchProvider(): WebSearchProvider {
  return {
    name: "mock",
    async search(query: string, limit = 3) {
      const count = Math.max(1, Math.min(limit, 3));
      return {
        ok: true,
        results: Array.from({ length: count }, (_, index) => ({
          title: `${query} source ${index + 1}`,
          url: `https://example.com/search/${encodeURIComponent(query)}/${index + 1}`,
          snippet: `Mock result for ${query}`
        }))
      };
    }
  };
}
