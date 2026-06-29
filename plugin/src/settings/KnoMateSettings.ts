/**
 * 文件功能：定义 KnoMate 插件设置模型和安全合并逻辑。
 * 边界说明：API key 只能存储在设置中，日志输出必须脱敏。
 */

export type KnoMateSettings = {
  backend: {
    host: string;
    port: number;
    logPath: string;
  };
  ollama: {
    baseUrl: string;
    model: string;
    embeddingModel: string;
  };
  openAICompatible: {
    baseUrl: string;
    apiKey: string;
    model: string;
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
  };
  writeBack: {
    defaultDirectory: string;
  };
};

export type PartialKnoMateSettings = {
  [K in keyof KnoMateSettings]?: Partial<KnoMateSettings[K]>;
};

/**
 * 创建安全默认设置。
 * @returns 插件首次加载时使用的设置
 */
export function createDefaultKnoMateSettings(): KnoMateSettings {
  return {
    backend: {
      host: "127.0.0.1",
      port: 48765,
      logPath: "logs/knomate-backend.log"
    },
    ollama: {
      baseUrl: "http://localhost:11434",
      model: "",
      embeddingModel: ""
    },
    openAICompatible: {
      baseUrl: "",
      apiKey: "",
      model: ""
    },
    webSearch: {
      enabled: false,
      provider: "tavily",
      apiKey: ""
    },
    indexing: {
      enabled: true,
      topK: 8,
      chunkSize: 1200
    },
    writeBack: {
      defaultDirectory: "KnoMate/Inbox"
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
      apiKey: settings.openAICompatible.apiKey ? "[redacted]" : ""
    },
    webSearch: {
      ...settings.webSearch,
      apiKey: settings.webSearch.apiKey ? "[redacted]" : ""
    }
  };
}
