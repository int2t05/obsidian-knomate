/**
 * 文件功能：组装插件运行期的索引、工具执行器和 WebSocket 客户端。
 * 边界说明：所有 Vault 读取通过 Obsidian API 适配器进入，后端不直接接触 Vault。
 */

import { Notice, TFile, TFolder, type App } from "obsidian";
import { createBackendWebSocketUrl } from "./backend/backendConnection";
import { createChatState } from "./chat/chatState";
import { createKeywordIndex, type KeywordIndex } from "./indexing/KeywordIndex";
import { parseMarkdownNote, type MarkdownChunk } from "./indexing/MarkdownParser";
import { searchCombinedIndex } from "./indexing/searchIndex";
import type { KnoMateSettings } from "./settings/KnoMateSettings";
import { createPluginToolExecutor, type PluginToolExecutor } from "./tools/pluginTools";
import { createVaultWriter, type VaultWriteAdapter } from "./writeback/vaultWriter";
import type { WriteProposal } from "./writeback/writePreview";
import { createKnoMateClientController, type KnoMateClientController } from "./ws/KnoMateClient";

export type KnoMateRuntime = {
  readonly client: KnoMateClientController;
  readonly tools: PluginToolExecutor;
  rebuildIndex(): Promise<void>;
  showIndexStatus(): void;
  close(): void;
};

type IndexState = {
  files: number;
  chunks: number;
  lastBuiltAt?: string;
};

/**
 * 创建插件运行期。
 * @param app Obsidian App
 * @param settings 当前插件设置
 * @returns 可供 main.ts 注册命令和视图使用的运行期对象
 */
export function createKnoMateRuntime(app: App, settings: KnoMateSettings): KnoMateRuntime {
  const keywordIndex = createKeywordIndex();
  const indexState: IndexState = { files: 0, chunks: 0 };
  const vaultWriter = createVaultWriter(createVaultWriteAdapter(app));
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
        vectorSearch: async () => []
      });
    }
  });
  const client = createKnoMateClientController(createChatState(), {
    executeTool: (call) => tools.execute(call),
    handleWriteDecision: (input) => vaultWriter.write({
      accepted: input.accepted,
      proposal: previewToProposal(input.preview)
    })
  });
  client.connect(createBackendWebSocketUrl(settings.backend));

  return {
    client,
    tools,
    async rebuildIndex() {
      await rebuildIndexes(app, settings, keywordIndex, indexState);
      new Notice(`KnoMate 索引已重建：${indexState.files} 个文件，${indexState.chunks} 个片段`);
    },
    showIndexStatus() {
      const built = indexState.lastBuiltAt ?? "尚未构建";
      new Notice(`KnoMate 索引状态：${indexState.files} 个文件，${indexState.chunks} 个片段，更新时间 ${built}`);
    },
    close() {
      client.close();
    }
  };
}

async function rebuildIndexes(
  app: App,
  settings: KnoMateSettings,
  keywordIndex: KeywordIndex,
  state: IndexState
): Promise<void> {
  const files = app.vault.getMarkdownFiles();
  let chunkCount = 0;

  for (const file of files) {
    const content = await app.vault.read(file);
    const parsed = parseMarkdownNote(file.path, content);
    const chunks = parsed.chunks.map((chunk) => trimChunk(chunk, settings.indexing.chunkSize));
    keywordIndex.addChunks(chunks);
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
