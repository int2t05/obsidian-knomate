/**
 * 文件功能：组装插件运行期的索引编排器、Vault 服务、工具执行器、WebSocket 客户端和后端进程管理。
 * 边界说明：所有 Vault 读取通过 Obsidian API 适配器进入，后端不直接接触 Vault。
 */

import { DEFAULT_BACKEND_ENTRY } from "@knomate/shared";
import { Notice, TFile, type App } from "obsidian";
import { createBackendProcessManager, type BackendProcessManager } from "./backend/BackendProcessManager";
import { createBackendWebSocketUrl } from "./backend/backendConnection";
import { createChatState } from "./chat/chatState";
import { createMemoryMessageHistoryStore, type MessageHistoryStorage } from "./chat/messageHistoryStore";
import { createIndexOrchestrator, type IndexSnapshot } from "./indexing/IndexOrchestrator";
import { searchCombinedIndex } from "./indexing/searchIndex";
import type { KnoMateSettings } from "./settings/KnoMateSettings";
import { createPluginToolExecutor, type PluginToolExecutor } from "./tools/pluginTools";
import { createVaultService, previewToProposal } from "./writeback/VaultService";
import { createKnoMateClientController, type KnoMateClientController } from "./ws/KnoMateClient";

export type { IndexSnapshot } from "./indexing/IndexOrchestrator";

export type KnoMateRuntime = {
  readonly client: KnoMateClientController;
  readonly tools: PluginToolExecutor;
  readonly backend: BackendProcessManager;
  rebuildIndex(): Promise<void>;
  showIndexStatus(): void;
  close(): void;
  getIndexSnapshot(): IndexSnapshot;
};

export type KnoMateRuntimeOptions = {
  app: App;
  settings: KnoMateSettings;
  messageHistory?: MessageHistoryStorage;
  initialMessages?: Array<{ role: string; content: string }>;
  indexSnapshot?: IndexSnapshot;
};

/**
 * 创建插件运行期，把索引、Vault、后端进程和 WebSocket 客户端组装在一起。
 */
export function createKnoMateRuntime(options: KnoMateRuntimeOptions): KnoMateRuntime {
  const { app, settings } = options;

  const indexOrchestrator = createIndexOrchestrator({ app, settings, savedSnapshot: options.indexSnapshot });
  const vaultService = createVaultService(app);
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
        keywordSearch: (text, limit) => indexOrchestrator.keywordIndex.search(text, limit),
        vectorSearch: async (text, limit) => {
          if (!indexOrchestrator.vectorIndex) {
            return [];
          }
          return indexOrchestrator.vectorIndex.search(text, limit);
        }
      });
    }
  });

  // 插件目录路径，用于解析后端入口的相对路径
  // Obsidian vault 路径结构：<vault>/.obsidian/plugins/knomate/
  // DataAdapter 接口不含 getBasePath()，但桌面端 FileSystemAdapter 实现了它
  const vaultBasePath = (app.vault.adapter as { getBasePath?(): string }).getBasePath?.() ?? "";
  const pluginDir = `${vaultBasePath}/.obsidian/plugins/knomate`;

  const backend = createBackendProcessManager({
    launch: {
      backendEntry: settings.backend.entryPath ?? DEFAULT_BACKEND_ENTRY,
      port: settings.backend.port,
      env: buildProviderEnv(settings)
    },
    cwd: pluginDir,
    async isHealthy() {
      try {
        const response = await fetch(`http://${settings.backend.host}:${settings.backend.port}/health`);
        return response.ok;
      } catch {
        return false;
      }
    },
    spawn(command, args, env, cwd) {
      // Obsidian 桌面端运行在 Electron 中，可直接使用 Node child_process
      const { spawn: nodeSpawn } = require("child_process") as typeof import("child_process");
      const child = nodeSpawn(command, args, {
        env: { ...process.env, ...env },
        cwd: cwd ?? pluginDir,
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

  const initialChat = createChatState();
  if (options.initialMessages?.length) {
    initialChat.messages = options.initialMessages as Array<{ role: "user" | "assistant"; content: string }>;
  }

  const client = createKnoMateClientController(initialChat, {
    executeTool: (call) => tools.execute(call),
    handleWriteDecision: (input) => vaultService.vaultWriter.write({
      accepted: input.accepted,
      proposal: previewToProposal(input.preview)
    })
  });

  client.subscribe(() => {
    void messageHistory.write("default", client.state.chat.messages);
  });

  client.connect(createBackendWebSocketUrl(settings.backend));

  const runtime: KnoMateRuntime = {
    client,
    tools,
    backend,
    async rebuildIndex() {
      const result = await indexOrchestrator.rebuild();
      if (!result.skipped) {
        new Notice(`KnoMate 索引已重建：${result.state.files} 个文件，${result.state.chunks} 个片段`);
      }
    },
    showIndexStatus() {
      const snapshot = indexOrchestrator.computeSnapshot();
      const built = snapshot.lastBuiltAt || "尚未构建";
      new Notice(`KnoMate 索引状态：${snapshot.files} 个文件，${snapshot.chunks} 个片段，更新时间 ${built}`);
    },
    close() {
      client.close();
      backend.stop();
    },
    getIndexSnapshot() {
      return indexOrchestrator.computeSnapshot();
    }
  };

  return runtime;
}

/**
 * 将 KnoMate 设置映射为后端子进程需要的环境变量。
 * @param settings 插件完整设置
 * @returns 环境变量键值对
 */
function buildProviderEnv(settings: KnoMateSettings): Record<string, string> {
  const env: Record<string, string> = {};
  const llm = settings.llmProvider;

  env.KNOMATE_PROVIDER = llm === "openai" ? "openai-compatible" : "ollama";

  if (llm === "openai") {
    const o = settings.openAICompatible;
    env.OPENAI_COMPATIBLE_BASE_URL = o.baseUrl;
    env.OPENAI_COMPATIBLE_API_KEY = o.apiKey;
    env.OPENAI_COMPATIBLE_MODEL = o.model;
  } else {
    env.OLLAMA_BASE_URL = settings.ollama.baseUrl;
    env.OLLAMA_MODEL = settings.ollama.model;
  }

  return env;
}