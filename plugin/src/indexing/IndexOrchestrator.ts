/**
 * 文件功能：编排关键词和向量索引的创建、重建与快照。
 * 边界说明：所有 Vault 读取通过 Obsidian API，不直接触碰文件系统。
 */

import { DEFAULT_EMBEDDING_DIMENSIONS, DEFAULT_OLLAMA_BASE_URL } from "@knomate/shared";
import type { App } from "obsidian";
import type { KnoMateSettings } from "../settings/KnoMateSettings";
import { createKeywordIndex, type KeywordIndex } from "./KeywordIndex";
import { parseMarkdownNote, type MarkdownChunk } from "./MarkdownParser";
import { OllamaEmbeddingProvider } from "./OllamaEmbeddingProvider";
import { OpenAIEmbeddingProvider } from "./OpenAIEmbeddingProvider";
import { createVectorIndex, type VectorIndex } from "./VectorIndex";

export type IndexOrchestrator = {
  readonly keywordIndex: KeywordIndex;
  readonly vectorIndex: VectorIndex | undefined;
  /** 返回索引状态和是否跳过了重建（指纹匹配） */
  rebuild(): Promise<{ state: IndexState; skipped: boolean }>;
  computeSnapshot(): IndexSnapshot;
};

export type IndexState = {
  files: number;
  chunks: number;
  lastBuiltAt: string;
};

export type IndexSnapshot = {
  fingerprint: string;
  files: number;
  chunks: number;
  lastBuiltAt: string;
};

export type IndexOrchestratorOptions = {
  app: App;
  settings: KnoMateSettings;
  savedSnapshot: IndexSnapshot | undefined;
};

/**
 * 创建索引编排器，管理关键词和向量索引的完整生命周期。
 */
export function createIndexOrchestrator(options: IndexOrchestratorOptions): IndexOrchestrator {
  const { app, settings } = options;
  const keywordIndex = createKeywordIndex();
  const vectorIndex = createVectorIndexIfConfigured(settings);
  const state: IndexState = { files: 0, chunks: 0, lastBuiltAt: "" };

  return {
    keywordIndex,
    vectorIndex,
    async rebuild() {
      const current = computeFingerprint(app);
      const saved = options.savedSnapshot;
      // 只有之前成功重建过（lastBuiltAt 非空）且指纹匹配时才跳过。防止中途保存的快照导致永久跳过。
      if (saved && saved.fingerprint === current && saved.lastBuiltAt) {
        state.files = saved.files;
        state.chunks = saved.chunks;
        state.lastBuiltAt = saved.lastBuiltAt;
        return { state, skipped: true };
      }
      await rebuildIndexes(app, settings, keywordIndex, vectorIndex, state);
      return { state, skipped: false };
    },
    computeSnapshot() {
      return { fingerprint: computeFingerprint(app), ...state };
    }
  };
}

function createVectorIndexIfConfigured(settings: KnoMateSettings): VectorIndex | undefined {
  if (settings.embeddingProvider === "openai") {
    const model = settings.openAICompatible.embeddingModel;
    const embeddingBaseUrl = settings.openAICompatible.embeddingBaseUrl || settings.openAICompatible.baseUrl;
    if (!model || !embeddingBaseUrl) {
      return undefined;
    }
    try {
      const dimensions = settings.openAICompatible.embeddingDimensions ?? 1536;
      const apiKey = settings.openAICompatible.embeddingApiKey || settings.openAICompatible.apiKey;
      const provider = new OpenAIEmbeddingProvider({
        baseUrl: embeddingBaseUrl,
        apiKey,
        model,
        dimensions
      });
      return createVectorIndex(provider);
    } catch {
      return undefined;
    }
  }

  // 默认使用 Ollama（本地优先）
  const model = settings.ollama.embeddingModel;
  if (!model) {
    return undefined;
  }
  try {
    const baseUrl = settings.ollama.embeddingBaseUrl || settings.ollama.baseUrl || DEFAULT_OLLAMA_BASE_URL;
    const dimensions = settings.ollama.embeddingDimensions ?? DEFAULT_EMBEDDING_DIMENSIONS;
    const provider = new OllamaEmbeddingProvider({ baseUrl, model, dimensions });
    return createVectorIndex(provider);
  } catch {
    return undefined;
  }
}

async function rebuildIndexes(
  app: App,
  settings: KnoMateSettings,
  keywordIndex: KeywordIndex,
  vectorIndex: VectorIndex | undefined,
  state: IndexState
): Promise<void> {
  const files = app.vault.getMarkdownFiles();
  let chunkCount = 0;

  for (const file of files) {
    const content = await app.vault.read(file);
    const parsed = parseMarkdownNote(file.path, content);
    const chunks = parsed.chunks.map((chunk) => trimChunk(chunk, settings.indexing.chunkSize));
    keywordIndex.addChunks(chunks);
    if (vectorIndex) {
      await Promise.all(chunks.map((chunk) => vectorIndex.addChunk({
        chunkId: chunk.chunkId,
        path: chunk.path,
        title: chunk.title,
        content: chunk.content
      })));
    }
    chunkCount += chunks.length;
  }

  state.files = files.length;
  state.chunks = chunkCount;
  state.lastBuiltAt = new Date().toISOString();
}

function trimChunk(chunk: MarkdownChunk, chunkSize: number): MarkdownChunk {
  return chunk.content.length <= chunkSize ? chunk : { ...chunk, content: chunk.content.slice(0, chunkSize) };
}

function computeFingerprint(app: App): string {
  const files = app.vault.getMarkdownFiles();
  const parts = files.map((f) => `${f.path}:${f.stat.mtime}`);
  return String(hashString(parts.sort().join("|")));
}

function hashString(value: string): number {
  let hash = 0;
  for (let i = 0; i < value.length; i += 1) {
    hash = ((hash << 5) - hash + value.charCodeAt(i)) | 0;
  }
  return hash;
}
