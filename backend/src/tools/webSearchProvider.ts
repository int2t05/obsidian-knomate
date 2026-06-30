/**
 * 文件功能：定义后端联网搜索 Provider。
 * 边界说明：联网搜索默认关闭；关闭时不得发起外部请求，启用时只通过显式配置的 Tavily API 调用。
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

export type TavilyWebSearchProviderConfig = {
  apiKey: string;
  fetch?: typeof fetch;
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
 * 创建 Tavily 联网搜索 Provider。
 * @param config Tavily API key 和可替换 fetch
 * @returns 真实联网搜索 Provider
 */
export function createTavilyWebSearchProvider(config: TavilyWebSearchProviderConfig): WebSearchProvider {
  return {
    name: "tavily",
    async search(query: string, limit = 5) {
      if (!config.apiKey) {
        return {
          ok: false,
          error: createKnoMateError("WEB_SEARCH_DISABLED", "Tavily API key is missing")
        };
      }

      try {
        const response = await (config.fetch ?? fetch)("https://api.tavily.com/search", {
          method: "POST",
          headers: {
            "Authorization": `Bearer ${config.apiKey}`,
            "content-type": "application/json"
          },
          body: JSON.stringify({
            query,
            max_results: Math.max(1, Math.min(limit, 10))
          })
        });
        const body = (await response.json()) as TavilySearchResponse;
        if (!response.ok) {
          return {
            ok: false,
            error: createKnoMateError("WEB_SEARCH_REQUEST_FAILED", maskSecret(body.error ?? `Tavily request failed with status ${response.status}`, config.apiKey))
          };
        }

        return {
          ok: true,
          results: (body.results ?? []).map((result) => {
            const mapped: WebSearchResult = {
              title: result.title,
              url: result.url
            };
            if (result.content !== undefined) {
              mapped.snippet = result.content;
            }
            return mapped;
          })
        };
      } catch (error) {
        return {
          ok: false,
          error: createKnoMateError("WEB_SEARCH_REQUEST_FAILED", maskSecret(String(error), config.apiKey))
        };
      }
    }
  };
}

type TavilySearchResponse = {
  results?: Array<{
    title: string;
    url: string;
    content?: string;
  }>;
  error?: string;
};

function maskSecret(message: string, secret: string): string {
  return secret ? message.split(secret).join("[redacted]") : message;
}
