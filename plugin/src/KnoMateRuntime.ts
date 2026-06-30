/**
 * 文件功能：组装插件运行期的索引、工具执行器、WebSocket 客户端和后端进程管理。
 * 边界说明：所有 Vault 读取通过 Obsidian API 适配器进入，后端不直接接触 Vault。
 */

import { Notice, TFile, TFolder, type App } from "obsidian";
import { createBackendProcessManager, type BackendProcessManager } from "./backend/BackendProcessManager";
import { createBackendWebSocketUrl } from "./backend/backendConnection";
import { createChatState } from "./chat/chatState";
import { createKeywordIndex, type KeywordIndex } from "./indexing/KeywordIndex";
import { parseMarkdownNote, type MarkdownChunk } from "./indexing/MarkdownParser";
import { OllamaEmbeddingProvider } from "./indexing/OllamaEmbeddingProvider";
import { searchCombinedIndex } from "./indexing/searchIndex";
import { createVectorIndex, type VectorIndex } from "./indexing/VectorIndex";
import type { KnoMateSettings } from "./settings/KnoMateSettings";
import { createPluginToolExecutor, type PluginToolExecutor } from "./tools/pluginTools";
import { createVaultWriter, type VaultWriteAdapter } from "./writeback/vaultWriter";
import type { WriteProposal } from "./writeback/writePreview";
import { createKnoMateClientController, type KnoMateClientController } from "./ws/KnoMateClient";
import { createMemoryMessageHistoryStore, type MessageHistoryStorage } from "./chat/messageHistoryStore";

export type IndexSnapshot = { fingerprint: string; files: number; chunks: number; lastBuiltAt: string };

export type KnoMateRuntime = {
  readonly client: KnoMateClientController;
  readonly tools: PluginToolExecutor;
  readonly backend: BackendProcessManager;
  rebuildIndex(): Promise<void>;
  showIndexStatus(): void;
  close(): void;
  getIndexSnapshot(): IndexSnapshot;
};

type IndexState = {
  files: number;
  chunks: number;
  lastBuiltAt?: string;
};

type KnoMatePluginData = {
  settings: KnoMateSettings;
  sessions?: Record<string, unknown[]>;
  indexState?: IndexState;
};

export type KnoMateRuntimeOptions = {
  app: App;
  settings: KnoMateSettings;
  messageHistory?: MessageHistoryStorage;
  initialMessages?: Array<{ role: string; content: string }>;
  indexSnapshot?: IndexSnapshot;
};

/**
 * 创建插件运行期。
 * @param options Obsidian App、设置和持久化存储
 * @returns 可供 main.ts 注册命令和视图使用的运行期对象
 */
export function createKnoMateRuntime(options: KnoMateRuntimeOptions): KnoMateRuntime {
  const { app, settings } = options;
  const keywordIndex = createKeywordIndex();
  const indexState: IndexState = { files: 0, chunks: 0 };
  const vaultWriter = createVaultWriter(createVaultWriteAdapter(app));
  const vectorIndex = createVectorIndexIfConfigured(settings);
  const messageHistory = options.messageHistory ?? createMemoryMessageHistoryStore();

  const tools = createPluginToolExecutor({
    getCurrentNotePath() {
      const file = app.workspace.getActiveFile();
      return Promise.resolve(file?.extension === "md" ? file.path : undefined);
    },
    async readNoteByPath(path) {
      const file = app.vault.getAbstractFileByPath(path);
      if (!(file instanceof TFile)) {
        return undefined;
      }
      return app.vault.read(file);
    },
    async searchNotes(query, topK) {
      return searchCombinedIndex({
        query,
        topK,
        keywordSearch: (text, limit) => keywordIndex.search(text, limit),
        vectorSearch: async (text, limit) => {
          if (!vectorIndex) {
            return [];
          }
          return vectorIndex.search(text, limit);
        }
      });
    }
  });

  const backend = createBackendProcessManager({
    launch: { backendEntry: "backend/dist/index.js", port: settings.backend.port },
    async isHealthy() {
      try {
        const response = await fetch(`http://${settings.backend.host}:${settings.backend.port}/health`);
        return response.ok;
      } catch {
        return false;
      }
    },
    spawn(command, args, env) {
      // Obsidian 桌面端运行在 Electron 中，可直接使用 Node child_process
      const { spawn: nodeSpawn } = require("child_process") as typeof import("child_process");
      const child = nodeSpawn(command, args, {
        env: { ...process.env, ...env },
        stdio: "pipe",
        detached: false
      });
      child.stderr?.on("data", (chunk: Buffer) => {
        console.error("[knomate-backend]", chunk.toString());
      });
      return {
        stop() {
          child.kill("SIGTERM");
        }
      };
    }
  });

  // 恢复上次会话的聊天记录
  const initialChat = createChatState();
  if (options.initialMessages?.length) {
    initialChat.messages = options.initialMessages as Array<{ role: "user" | "assistant"; content: string }>;
  }

  const client = createKnoMateClientController(initialChat, {
    executeTool: (call) => tools.execute(call),
    handleWriteDecision: (input) => vaultWriter.write({
      accepted: input.accepted,
      proposal: previewToProposal(input.preview)
    })
  });

  // 每次聊天状态变化时自动持久化
  client.subscribe(() => {
    void messageHistory.write("default", client.state.chat.messages);
  });

  client.connect(createBackendWebSocketUrl(settings.backend));

  return {
    client,
    tools,
    backend,
    async rebuildIndex() {
      const current = computeFingerprint(app);
      const saved = options.indexSnapshot;
      if (saved && saved.fingerprint === current) {
        indexState.files = saved.files;
        indexState.chunks = saved.chunks;
        indexState.lastBuiltAt = saved.lastBuiltAt;
        return;
      }
      await rebuildIndexes(app, settings, keywordIndex, vectorIndex, indexState);
      new Notice(`KnoMate 索引已重建：${indexState.files} 个文件，${indexState.chunks} 个片段`);
    },
    showIndexStatus() {
      const built = indexState.lastBuiltAt ?? "尚未构建";
      new Notice(`KnoMate 索引状态：${indexState.files} 个文件，${indexState.chunks} 个片段，更新时间 ${built}`);
    },
    close() {
      client.close();
      backend.stop();
    },
    getIndexSnapshot(): IndexSnapshot {
      const fingerprint = computeFingerprint(app);
      return { fingerprint, files: indexState.files, chunks: indexState.chunks, lastBuiltAt: indexState.lastBuiltAt ?? new Date().toISOString() };
    }
  };
}

function createVectorIndexIfConfigured(settings: KnoMateSettings): VectorIndex | undefined {
  const baseUrl = settings.ollama.baseUrl || "http://localhost:11434";
  const model = settings.ollama.embeddingModel;
  if (!model) {
    return undefined;
  }
  try {
    const provider = new OllamaEmbeddingProvider({ baseUrl, model, dimensions: 768 });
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

function createVaultWriteAdapter(app: App): VaultWriteAdapter {
  return {
    async create(path, content) {
      await ensureParentFolders(app, path);
      await app.vault.create(path, content);
    },
    async exists(path) {
      return app.vault.getAbstractFileByPath(path) !== null;
    },
    async read(path) {
      return app.vault.read(getMarkdownFile(app, path));
    },
    async modify(path, content) {
      await app.vault.modify(getMarkdownFile(app, path), content);
    }
  };
}

function previewToProposal(preview: { operation: WriteProposal["action"]; targetPath: string; content: string; sources?: WriteProposal["sources"] }): WriteProposal {
  const proposal: WriteProposal = {
    action: preview.operation,
    targetPath: preview.targetPath,
    content: preview.content
  };
  if (preview.sources !== undefined) {
    proposal.sources = preview.sources;
  }
  return proposal;
}

function getMarkdownFile(app: App, path: string): TFile {
  const file = app.vault.getAbstractFileByPath(path);
  if (!(file instanceof TFile)) {
    throw new Error(`不是 Markdown 文件: ${path}`);
  }
  return file;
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

async function ensureParentFolders(app: App, path: string): Promise<void> {
  const parts = path.split("/").filter(Boolean);
  parts.pop();
  let current = "";
  for (const part of parts) {
    current = current ? `${current}/${part}` : part;
    const existing = app.vault.getAbstractFileByPath(current);
    if (existing === null) {
      await app.vault.createFolder(current);
    } else if (!(existing instanceof TFolder)) {
      throw new Error(`写回目录路径已被文件占用: ${current}`);
    }
  }
}
