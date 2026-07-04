/**
 * 文件功能：定义 KnoMate 插件设置模型和安全合并逻辑。
 * 边界说明：API key 只能存储在设置中，日志输出必须脱敏。
 */

import {
  DEFAULT_BACKEND_HOST,
  DEFAULT_BACKEND_PORT,
  DEFAULT_OLLAMA_BASE_URL,
  DEFAULT_TOP_K,
  DEFAULT_CHUNK_SIZE,
  DEFAULT_WRITE_BACK_DIRECTORY
} from "@knomate/shared";

/** 模型 Provider 选项 */
export type ProviderChoice = "ollama" | "openai";

export type KnoMateSettings = {
  backend: {
    host: string;
    port: number;
    entryPath?: string;
  };
  /** 聊天模型 Provider */
  llmProvider: ProviderChoice;
  /** Embedding Provider */
  embeddingProvider: ProviderChoice;
  ollama: {
    baseUrl: string;
    model: string;
    embeddingBaseUrl?: string;
    embeddingModel: string;
    embeddingDimensions?: number;
  };
  openAICompatible: {
    baseUrl: string;
    apiKey: string;
    model: string;
    embeddingBaseUrl?: string;
    /** Embedding 专用 API Key，留空则回退到 apiKey */
    embeddingApiKey?: string;
    embeddingModel: string;
    embeddingDimensions?: number;
  };
  webSearch: {
    enabled: boolean;
    provider: string;
    apiKey: string;
  };
  indexing: {
    enabled: boolean;
    topK: number;
    chunkSize: number;
    /** 多轮对话携带的历史轮数（每轮 = 用户消息 + assistant 回复），默认 10 */
    contextTurns: number;
  };
  writeBack: {
    defaultDirectory: string;
  };
};

export type PartialKnoMateSettings = {
  [K in keyof KnoMateSettings]?: K extends "llmProvider" | "embeddingProvider"
    ? KnoMateSettings[K]
    : Partial<KnoMateSettings[K]>;
};

/**
 * 创建安全默认设置。
 * @returns 插件首次加载时使用的设置
 */
export function createDefaultKnoMateSettings(): KnoMateSettings {
  return {
    backend: {
      host: DEFAULT_BACKEND_HOST,
      port: DEFAULT_BACKEND_PORT
    },
    llmProvider: "ollama",
    embeddingProvider: "ollama",
    ollama: {
      baseUrl: DEFAULT_OLLAMA_BASE_URL,
      model: "",
      embeddingBaseUrl: "",
      embeddingModel: ""
    },
    openAICompatible: {
      baseUrl: "",
      apiKey: "",
      model: "",
      embeddingBaseUrl: "",
      embeddingApiKey: "",
      embeddingModel: ""
    },
    webSearch: {
      enabled: false,
      provider: "tavily",
      apiKey: ""
    },
    indexing: {
      enabled: true,
      topK: DEFAULT_TOP_K,
      chunkSize: DEFAULT_CHUNK_SIZE,
      contextTurns: 10
    },
    writeBack: {
      defaultDirectory: DEFAULT_WRITE_BACK_DIRECTORY
    }
  };
}

/**
 * 合并用户设置和默认设置。
 * @param defaults 默认设置
 * @param incoming 用户保存的部分设置
 * @returns 合并后的完整设置
 */
export function mergeKnoMateSettings(defaults: KnoMateSettings, incoming: PartialKnoMateSettings): KnoMateSettings {
  return {
    llmProvider: incoming.llmProvider ?? defaults.llmProvider,
    embeddingProvider: incoming.embeddingProvider ?? defaults.embeddingProvider,
    backend: { ...defaults.backend, ...incoming.backend },
    ollama: { ...defaults.ollama, ...incoming.ollama },
    openAICompatible: { ...defaults.openAICompatible, ...incoming.openAICompatible },
    webSearch: { ...defaults.webSearch, ...incoming.webSearch },
    indexing: { ...defaults.indexing, ...incoming.indexing },
    writeBack: { ...defaults.writeBack, ...incoming.writeBack }
  };
}

/**
 * 生成可写入日志的脱敏设置。
 * @param settings 完整设置
 * @returns 隐藏密钥后的设置副本
 */
export function redactSettingsForLog(settings: KnoMateSettings): KnoMateSettings {
  return {
    ...settings,
    openAICompatible: {
      ...settings.openAICompatible,
      apiKey: settings.openAICompatible.apiKey ? "[redacted]" : "",
      embeddingApiKey: settings.openAICompatible.embeddingApiKey ? "[redacted]" : ""
    },
    webSearch: {
      ...settings.webSearch,
      apiKey: settings.webSearch.apiKey ? "[redacted]" : ""
    }
  };
}
