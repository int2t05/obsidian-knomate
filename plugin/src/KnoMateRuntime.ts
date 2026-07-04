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
import { createSessionManager, type SessionManager, type SessionMeta } from "./chat/sessionManager";
import { createIndexOrchestrator, type IndexSnapshot } from "./indexing/IndexOrchestrator";
import { searchCombinedIndex } from "./indexing/searchIndex";
import type { KnoMateSettings } from "./settings/KnoMateSettings";
import { createPluginToolExecutor, type PluginToolExecutor } from "./tools/pluginTools";
import { createVaultService, previewToProposal } from "./writeback/VaultService";
import { createKnoMateClientController, type KnoMateClientController } from "./ws/KnoMateClient";

export type { IndexSnapshot } from "./indexing/IndexOrchestrator";

/** 后端启动后健康检查轮询最大等待时间（毫秒） */
const BACKEND_STARTUP_POLL_MS = 10_000;
/** 健康检查轮询间隔（毫秒） */
const HEALTH_POLL_INTERVAL_MS = 300;

export type KnoMateRuntime = {
  readonly client: KnoMateClientController;
  readonly tools: PluginToolExecutor;
  readonly backend: BackendProcessManager;
  readonly sessions: SessionManager;
  /** 启动后端并连接 WebSocket，完成后端可用 */
  start(): Promise<void>;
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
  savedSessionsMeta?: Record<string, SessionMeta>;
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
      child.stdout?.on("data", (chunk: Buffer) => {
        console.info("[knomate-backend]", chunk.toString());
      });
      child.stderr?.on("data", (chunk: Buffer) => {
        console.error("[knomate-backend]", chunk.toString());
      });
      child.on("error", (err: Error) => {
        console.error("[knomate-backend] spawn failed:", err.message);
      });
      return {
        stop() {
          child.kill("SIGTERM");
          // Windows 上 SIGTERM 可能不生效，加 SIGKILL 兜底
          setTimeout(() => {
            if (child.exitCode === null && child.signalCode === null) {
              child.kill("SIGKILL");
            }
          }, 2000);
        },
        get child() { return child; }
      };
    }
  });

  // ─── 会话管理 ───
  const sessions = createSessionManager(
    messageHistory,
    (newSessionId) => {
      // 切换会话：清空聊天状态，加载新会话消息
      client.clearChat();
      void messageHistory.read(newSessionId).then((msgs) => {
        const chat = createChatState();
        chat.messages = msgs as Array<{ role: "user" | "assistant"; content: string }>;
        client.loadMessages(chat);
      });
    },
    options.savedSessionsMeta
  );

  // 加载初始会话消息
  const initialChat = createChatState();
  const initialMessages = options.initialMessages?.length
    ? options.initialMessages
    : undefined;
  if (initialMessages) {
    initialChat.messages = initialMessages as Array<{ role: "user" | "assistant"; content: string }>;
  }

  const client = createKnoMateClientController(initialChat, {
    executeTool: (call) => tools.execute(call),
    handleWriteDecision: (input) => vaultService.vaultWriter.write({
      accepted: input.accepted,
      proposal: previewToProposal(input.preview)
    }),
    contextTurns: settings.indexing.contextTurns
  });

  // 监听状态变化，持久化当前会话；首条用户消息自动设置会话标题
  let lastWritten: string | undefined;
  client.subscribe(() => {
    const msgs = client.state.chat.messages;
    // 避免重复写入
    const key = JSON.stringify(msgs);
    if (key === lastWritten) {
      return;
    }
    lastWritten = key;
    void messageHistory.write(sessions.activeId, msgs);
    // 首条用户消息自动命名会话
    const firstUser = msgs.find((m) => m.role === "user");
    if (firstUser) {
      const title = firstUser.content.slice(0, 40) + (firstUser.content.length > 40 ? "…" : "");
      sessions.setTitle(sessions.activeId, title);
    }
  });

  const wsUrl = createBackendWebSocketUrl(settings.backend);

  const runtime: KnoMateRuntime = {
    client,
    tools,
    backend,
    sessions,
    async start() {
      await backend.start();
      await waitForBackendHealth(settings.backend.host, settings.backend.port, BACKEND_STARTUP_POLL_MS);
      client.connect(wsUrl);
    },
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
    async close() {
      client.close();
      await backend.stop();
    },
    getIndexSnapshot() {
      return indexOrchestrator.computeSnapshot();
    }
  };

  return runtime;
}

/**
 * 轮询等待后端 /health 就绪。
 * @param host 后端主机
 * @param port 后端端口
 * @param timeoutMs 最大等待时间
 */
async function waitForBackendHealth(host: string, port: number, timeoutMs: number): Promise<void> {
  const start = Date.now();
  while (Date.now() - start < timeoutMs) {
    try {
      const response = await fetch(`http://${host}:${port}/health`);
      if (response.ok) {
        return;
      }
    } catch {
      // 后端尚未就绪，继续轮询
    }
    await new Promise((resolve) => setTimeout(resolve, HEALTH_POLL_INTERVAL_MS));
  }
  // 超时不报错：可能是后端未配置模型等非致命场景，WebSocket 客户端会自行显示连接状态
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

  // 联网搜索配置
  if (settings.webSearch.enabled && settings.webSearch.apiKey) {
    env.WEB_SEARCH_ENABLED = "true";
    env.WEB_SEARCH_PROVIDER = settings.webSearch.provider || "tavily";
    env.WEB_SEARCH_API_KEY = settings.webSearch.apiKey;
  }

  return env;
}