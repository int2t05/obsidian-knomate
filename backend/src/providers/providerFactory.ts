/**
 * 文件功能：根据环境变量创建后端模型 Provider。
 * 边界说明：这里只读取配置并创建 Provider，不记录 API key。
 */

import { DEFAULT_MODEL_TIMEOUT_MS, DEFAULT_OLLAMA_BASE_URL } from "@knomate/shared";
import { OllamaProvider } from "./OllamaProvider";
import { OpenAICompatibleProvider } from "./OpenAICompatibleProvider";
import type { AgentProvider } from "./Provider";

export type ProviderEnvironment = Record<string, string | undefined>;

/**
 * 从环境变量创建模型 Provider，默认本地 Ollama 优先。
 * @param env 环境变量
 * @returns 可用于 AgentRunner 的 Provider
 */
export function createProviderFromEnv(env: ProviderEnvironment): AgentProvider {
  const provider = env.KNOMATE_PROVIDER ?? "ollama";

  if (provider === "openai-compatible") {
    const baseUrl = env.OPENAI_COMPATIBLE_BASE_URL;
    const apiKey = env.OPENAI_COMPATIBLE_API_KEY;
    const model = env.OPENAI_COMPATIBLE_MODEL;
    if (!baseUrl || !apiKey || !model) {
      throw new Error("MODEL_CONFIG_MISSING: OpenAI-compatible base URL, API key and model are required");
    }
    return new OpenAICompatibleProvider({
      baseUrl,
      apiKey,
      model,
      timeoutMs: Number(env.MODEL_TIMEOUT_MS ?? DEFAULT_MODEL_TIMEOUT_MS)
    });
  }

  const baseUrl = env.OLLAMA_BASE_URL ?? DEFAULT_OLLAMA_BASE_URL;
  const model = env.OLLAMA_MODEL;
  if (!model) {
    throw new Error("MODEL_CONFIG_MISSING: OLLAMA_MODEL is required");
  }

  return new OllamaProvider({
    baseUrl,
    model,
    timeoutMs: Number(env.MODEL_TIMEOUT_MS ?? DEFAULT_MODEL_TIMEOUT_MS)
  });
}
