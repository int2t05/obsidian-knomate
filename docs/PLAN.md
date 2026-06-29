# KnoMate MVP Implementation Plan

> Current implementation note (2026-06-29): this file started as the first system-skeleton plan. The current codebase has moved beyond the skeleton in several areas: shared write-preview protocol, real Ollama/OpenAI-compatible chat providers, Tavily web search provider, backend runtime wiring, WebSocket `user_message` handling, plugin `tool_call`/`write_preview` dispatch, Ollama embedding provider, combined local search helper, write-preview payloads, create-note overwrite protection, and Obsidian view/command registration are now implemented and covered by tests. Remaining open work is tracked in code comments and summarized in `docs/MVP_IMPLEMENTATION_STATUS.md`.

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** 搭建 KnoMate MVP 的自主 TypeScript/Node 系统骨架，使 Obsidian 插件、Node 后端、shared 协议包、索引、Agent Runtime、写回确认和测试结构具备清晰边界。

**Architecture:** 采用 npm workspaces 管理 `plugin/`、`backend/`、`shared/` 三个包。插件负责 Obsidian UI、设置、索引、Vault 工具执行和写回确认；Node 后端负责 Agent Runtime、Provider、ToolRegistry、WebSocket 和联网搜索；shared 包定义协议类型、工具 schema、错误码和状态枚举。现有 `obsidian-bmo-chatbot`、`nanobot`、`obsidian-umbra` 只作为参考源码和逻辑复用来源，不作为运行依赖或构建输入。

**Tech Stack:** TypeScript, npm workspaces, esbuild, tsup, Vitest, happy-dom, ws, Ajv, Obsidian Plugin API.

---

## 0. 执行状态

截至 2026-06-29，第一版系统骨架已按本计划完成落地；本节为历史骨架状态记录，最新实现状态以 `docs/MVP_IMPLEMENTATION_STATUS.md` 为准：

- 已创建根 `package.json`、`tsconfig.base.json`、`vitest.config.ts`，并使用 npm workspaces 管理 `shared/`、`backend/`、`plugin/`。
- 已创建 `shared/` 协议包，包含 WebSocket 事件、任务状态、工具定义、错误码、工具 JSON Schema 和 Ajv 校验器。
- 已创建 `backend/` 后端包，包含 WebSocket 服务、AgentLoop、AgentRunner、SessionStore、Provider 接口、Ollama/OpenAI-compatible Provider 骨架、ToolRegistry、pluginToolBridge、WebSearchProvider。
- 已创建 `plugin/` 插件包，包含 Obsidian manifest、入口、设置、视图模型、聊天状态、后端启动命令、WebSocket 客户端控制器、MarkdownParser、KeywordIndex、EmbeddingProvider、HashEmbeddingProvider、VectorIndex、IndexStore、插件工具执行、写回预览、diff 和 vaultWriter。
- 测试目录已按项目最新约定统一使用 `test/`，不使用本计划早期草稿中的 `tests/`。
- 当前验证结果：`npm test`、`npm run typecheck`、`npm run build` 均通过。
- Historical note: this skeleton-era pending-work summary is superseded by `docs/MVP_IMPLEMENTATION_STATUS.md`; several items listed here are now implemented, and the remaining open work is tracked there.

---

## 1. 计划原则

本计划是第一版系统结构搭建计划，不追求完整业务细节落地。每个任务都应建立稳定的文件边界、模块职责和测试落点，为后续实现完整 MVP 留出清晰路径。

执行原则：

- 优先搭建自主项目结构，不在运行时依赖 `nanobot`、`obsidian-bmo-chatbot`、`obsidian-umbra`。
- 优先复用已有仓库的代码逻辑和设计经验，并在新架构中优化改进。
- 不复制大段旧代码作为最终结构；如确需迁移局部逻辑，应先抽象职责，再放入 `plugin/`、`backend/` 或 `shared/` 的目标文件。
- 所有跨包协议先进入 `shared/`，避免插件和后端各自定义一套类型。
- 所有 Vault 读写只能在 `plugin/` 执行。
- 后端不得直接扫描、读取、写入 Vault。
- 第一版测试重点是协议、状态机、索引纯逻辑、工具校验、WebSocket 消息流和写回边界。

## 2. 参考源码复用策略

### `obsidian-bmo-chatbot`

复用方向：

- Obsidian 插件入口、manifest、esbuild 配置思路。
- 侧边栏聊天视图结构。
- 设置页分组方式。
- Ollama、REST/OpenAI-compatible 配置字段经验。
- Markdown 渲染、消息历史、当前笔记读取的交互思路。

优化方向：

- 将 UI、设置、WebSocket 客户端、索引、Vault 工具拆成独立模块，避免单个 view 文件过大。
- 不沿用多 Provider UI 的复杂度，第一版只规划 Ollama 和 OpenAI-compatible。
- 不把模型调用写在插件 UI 内，改由后端 Agent Runtime 统一处理。

### `nanobot`

复用方向：

- `AgentLoop` / `AgentRunner` / `Provider` / `ToolRegistry` / `Session` 的分层思想。
- 工具调用循环：messages -> provider -> tool calls -> tool results -> final answer。
- WebSocket 事件风格：`ready`、`message`、`delta`、`error`。
- 工具 schema、参数校验、错误返回、超时限制和最大循环次数。

优化方向：

- 用 TypeScript/Node 重建最小必要能力。
- 不引入 Python、pydantic、aiohttp、nanobot runtime。
- 将 Obsidian 工具执行权留在插件端。

### `obsidian-umbra`

复用方向：

- 增量索引和缓存思路。
- Markdown 标题、frontmatter、路径、标签解析思路。
- 关键词归一化、停用词、CamelCase/短横线/下划线处理思路。
- 语义索引接口和文档切片策略。
- 受保护区域规则，用于后续写回和双链扩展。

优化方向：

- 用 TypeScript 实现插件内索引。
- 第一版先建立 `EmbeddingProvider` 接口和 Fake/Hash embedding 测试实现。
- 不引入 Python 模型链路，不要求 GPU。

## 3. 文件结构总览

计划创建或改造的主要文件：

```text
package.json
tsconfig.base.json
vitest.config.ts

shared/
  package.json
  tsconfig.json
  src/index.ts
  src/protocol/events.ts
  src/protocol/tasks.ts
  src/protocol/tools.ts
  src/protocol/errors.ts
  src/schemas/toolSchemas.ts
  src/schemas/validators.ts
  tests/protocol.test.ts
  tests/toolSchemas.test.ts

backend/
  package.json
  tsconfig.json
  tsup.config.ts
  src/index.ts
  src/server/websocketServer.ts
  src/agent/AgentLoop.ts
  src/agent/AgentRunner.ts
  src/agent/SessionStore.ts
  src/tools/ToolRegistry.ts
  src/tools/pluginToolBridge.ts
  src/tools/webSearchProvider.ts
  src/providers/Provider.ts
  src/providers/OllamaProvider.ts
  src/providers/OpenAICompatibleProvider.ts
  src/config/backendConfig.ts
  tests/websocketServer.test.ts
  tests/agentRunner.test.ts
  tests/toolRegistry.test.ts
  tests/webSearchProvider.test.ts

plugin/
  package.json
  tsconfig.json
  esbuild.config.mjs
  manifest.json
  styles.css
  src/main.ts
  src/settings/KnoMateSettings.ts
  src/settings/KnoMateSettingTab.ts
  src/backend/BackendProcessManager.ts
  src/ws/KnoMateClient.ts
  src/views/KnoMateView.ts
  src/chat/chatState.ts
  src/chat/messageHistoryStore.ts
  src/indexing/MarkdownParser.ts
  src/indexing/KeywordIndex.ts
  src/indexing/EmbeddingProvider.ts
  src/indexing/HashEmbeddingProvider.ts
  src/indexing/VectorIndex.ts
  src/indexing/IndexStore.ts
  src/tools/pluginTools.ts
  src/writeback/writePreview.ts
  src/writeback/diffPreview.ts
  src/writeback/vaultWriter.ts
  tests/setup.ts
  tests/settings.test.ts
  tests/backendProcessManager.test.ts
  tests/knomateClient.test.ts
  tests/chatState.test.ts
  tests/markdownParser.test.ts
  tests/keywordIndex.test.ts
  tests/vectorIndex.test.ts
  tests/pluginTools.test.ts
  tests/writePreview.test.ts
  tests/vaultWriter.test.ts
```

## 4. 阶段任务

### Task 1: 建立 monorepo 与基础工具链

**目标：** 建立 `plugin/`、`backend/`、`shared/` 三包结构和统一 TypeScript/Vitest 基础。

**Files:**

- Create: `package.json`
- Create: `tsconfig.base.json`
- Create: `vitest.config.ts`
- Create: `shared/package.json`
- Create: `shared/tsconfig.json`
- Create: `backend/package.json`
- Create: `backend/tsconfig.json`
- Create: `backend/tsup.config.ts`
- Create: `plugin/package.json`
- Create: `plugin/tsconfig.json`
- Create: `plugin/esbuild.config.mjs`

**职责说明：**

- 根 `package.json` 使用 npm workspaces 管理三个包。
- 根脚本提供 `build`、`typecheck`、`test`、`test:watch`。
- `shared` 输出协议和 schema。
- `backend` 使用 tsup 或 esbuild 构建 Node 本地服务。
- `plugin` 使用 esbuild 构建 Obsidian 插件产物。
- Vitest 统一覆盖三个包，插件 DOM 测试使用 happy-dom。

**Tests:**

- Create: `shared/tests/protocol.test.ts`
- Create: `backend/tests/toolRegistry.test.ts`
- Create: `plugin/tests/settings.test.ts`

**测试场景：**

- workspace 能识别三个包。
- `shared` 能被 `backend` 和 `plugin` 通过包名引用。
- Vitest 能发现三个包下的测试文件。
- TypeScript path 或 package exports 不产生循环依赖。

**验证命令：**

```bash
npm install
npm run typecheck
npm test
npm run build
```

**完成标准：**

- 三个包可以独立 typecheck。
- 根目录可以统一运行测试。
- 构建产物不引用旧仓库目录。

### Task 2: 定义 shared 协议、状态和工具 schema

**目标：** 先锁定插件和后端的通信契约，避免两端各自发明事件结构。

**Files:**

- Create: `shared/src/index.ts`
- Create: `shared/src/protocol/events.ts`
- Create: `shared/src/protocol/tasks.ts`
- Create: `shared/src/protocol/tools.ts`
- Create: `shared/src/protocol/errors.ts`
- Create: `shared/src/schemas/toolSchemas.ts`
- Create: `shared/src/schemas/validators.ts`
- Test: `shared/tests/protocol.test.ts`
- Test: `shared/tests/toolSchemas.test.ts`

**职责说明：**

- `events.ts` 定义 `ready`、`message`、`delta`、`error`、`task_status`、`tool_call`、`tool_result`、`write_preview`、`write_decision`、`cancel_task`、`heartbeat`。
- `tasks.ts` 定义 `TaskId`、`TaskStatus`、`TaskContext`、任务生命周期状态。
- `tools.ts` 定义 `ToolDefinition`、`ToolCallEnvelope`、`ToolResultEnvelope`、`ToolScope`。
- `errors.ts` 定义结构化错误码，例如 `INVALID_TOOL_ARGUMENTS`、`MODEL_TIMEOUT`、`WEBSOCKET_DISCONNECTED`、`WRITE_REJECTED`。
- `toolSchemas.ts` 定义 `read_current_note`、`search_notes`、`get_note_by_path`、`web_search`、`propose_note_write` 的 JSON Schema。
- `validators.ts` 封装 Ajv，提供 `validateToolArguments` 和 `validateEventEnvelope`。

**测试场景：**

- 合法 `search_notes` 参数通过校验。
- 缺少 `query` 的 `search_notes` 参数被拒绝。
- `propose_note_write` 只能接受 `create_note`、`append_to_current_note`、`update_note`。
- 未知事件类型被拒绝。
- 错误 envelope 必须包含 `code` 和 `message`。

**验证命令：**

```bash
npm test --workspace shared
npm run typecheck --workspace shared
```

**完成标准：**

- shared 包导出所有插件和后端需要的协议类型。
- 所有工具参数有 JSON Schema。
- Ajv 校验逻辑有单元测试覆盖。

### Task 3: 搭建 backend WebSocket 服务骨架

**目标：** 建立本地 Node 后端的启动入口、WebSocket 服务、任务连接管理和基础事件响应。

**Files:**

- Create: `backend/src/index.ts`
- Create: `backend/src/config/backendConfig.ts`
- Create: `backend/src/server/websocketServer.ts`
- Test: `backend/tests/websocketServer.test.ts`

**职责说明：**

- `index.ts` 读取后端配置并启动 WebSocket 服务。
- `backendConfig.ts` 管理 host、port、日志级别、模型超时、工具超时、最大工具循环次数。
- `websocketServer.ts` 基于 `ws` 提供本地 WebSocket 服务。
- 连接建立后发送 `ready`。
- 收到 `heartbeat` 返回或记录连接活跃状态。
- 收到非法事件返回结构化 `error`。
- 收到 `user_message` 后先进入 AgentLoop 的占位入口，后续任务接入完整 Agent。

**测试场景：**

- WebSocket 客户端连接后收到 `ready`。
- 客户端发送 malformed JSON，服务端返回 `error`。
- 客户端发送未知事件，服务端返回 `error`。
- 关闭服务后端口释放。

**验证命令：**

```bash
npm test --workspace backend -- websocketServer
npm run typecheck --workspace backend
npm run build --workspace backend
```

**完成标准：**

- 后端可以独立启动。
- WebSocket 基础协议可测试。
- 未接入 Agent 时也能返回明确错误或占位状态。

### Task 4: 搭建 Agent Runtime 模板

**目标：** 在后端建立 Agent 分层模板：AgentLoop、AgentRunner、Provider、ToolRegistry、SessionStore。

**Files:**

- Create: `backend/src/agent/AgentLoop.ts`
- Create: `backend/src/agent/AgentRunner.ts`
- Create: `backend/src/agent/SessionStore.ts`
- Create: `backend/src/providers/Provider.ts`
- Create: `backend/src/providers/OllamaProvider.ts`
- Create: `backend/src/providers/OpenAICompatibleProvider.ts`
- Create: `backend/src/tools/ToolRegistry.ts`
- Create: `backend/src/tools/pluginToolBridge.ts`
- Test: `backend/tests/agentRunner.test.ts`
- Test: `backend/tests/toolRegistry.test.ts`

**职责说明：**

- `AgentLoop` 负责单个任务生命周期、状态发布、会话上下文装配。
- `AgentRunner` 负责模型调用、工具调用、工具结果回填、最终回答。
- `SessionStore` 维护运行期 session，不作为长期持久化来源。
- `Provider.ts` 定义统一 Provider 接口和模型响应格式。
- `OllamaProvider` 和 `OpenAICompatibleProvider` 先建立接口模板和请求边界。
- `ToolRegistry` 注册工具定义，使用 shared schema + Ajv 校验参数。
- `pluginToolBridge` 负责把 plugin scope 工具调用转成 WebSocket `tool_call`，等待插件回传 `tool_result`。

**测试场景：**

- `ToolRegistry` 拒绝未知工具。
- `ToolRegistry` 拒绝非法参数。
- `AgentRunner` 在 Provider 返回 final answer 时结束。
- `AgentRunner` 在 Provider 返回 tool call 时调用 ToolRegistry。
- `AgentRunner` 超过最大工具循环时返回结构化错误。
- `pluginToolBridge` 能为同一个 `callId` 匹配返回结果。

**验证命令：**

```bash
npm test --workspace backend -- agentRunner toolRegistry
npm run typecheck --workspace backend
```

**完成标准：**

- Agent Runtime 分层文件齐全。
- 后端具备最小工具循环模板。
- Provider 具体网络请求可后续补强，但接口和测试边界已稳定。

### Task 5: 搭建 plugin Obsidian 插件骨架

**目标：** 建立自主 `plugin/` 包，包含 manifest、入口、设置、侧边栏视图和样式。

**Files:**

- Create: `plugin/manifest.json`
- Create: `plugin/styles.css`
- Create: `plugin/src/main.ts`
- Create: `plugin/src/settings/KnoMateSettings.ts`
- Create: `plugin/src/settings/KnoMateSettingTab.ts`
- Create: `plugin/src/views/KnoMateView.ts`
- Create: `plugin/src/chat/chatState.ts`
- Create: `plugin/src/chat/messageHistoryStore.ts`
- Test: `plugin/tests/setup.ts`
- Test: `plugin/tests/settings.test.ts`
- Test: `plugin/tests/chatState.test.ts`

**参考源码：**

- `obsidian-bmo-chatbot/src/main.ts`
- `obsidian-bmo-chatbot/src/view.ts`
- `obsidian-bmo-chatbot/src/settings.ts`
- `obsidian-bmo-chatbot/src/components/chat/*`

**职责说明：**

- `main.ts` 注册插件、侧边栏 view、设置页、命令。
- `KnoMateSettings.ts` 定义默认设置：后端端口、Ollama、OpenAI-compatible、联网搜索、索引、写回目录。
- `KnoMateSettingTab.ts` 渲染设置页分组。
- `KnoMateView.ts` 渲染消息流、输入框、任务状态、连接状态、写回确认入口。
- `chatState.ts` 管理 UI 状态，不直接包含 DOM 操作。
- `messageHistoryStore.ts` 负责插件 data 中的会话历史读写。

**测试场景：**

- 默认设置不包含明文 API key 输出到日志字段。
- 设置 merge 后保留未知字段之外的安全默认值。
- `chatState` 能处理 user message、delta、message、task_status、error。
- 历史记录 store 可以保存和读取会话消息。

**验证命令：**

```bash
npm test --workspace plugin -- settings chatState
npm run typecheck --workspace plugin
npm run build --workspace plugin
```

**完成标准：**

- 插件包可以构建出 Obsidian 可加载产物。
- UI 结构参考 BMO，但代码边界按 KnoMate 重新拆分。
- 插件尚未需要完整 Agent 功能，也能显示基础聊天和状态容器。

### Task 6: 实现插件启动后端与 WebSocket 客户端模板

**目标：** 让插件能够管理本地 Node 后端生命周期，并与后端通过 WebSocket 协议通信。

**Files:**

- Create: `plugin/src/backend/BackendProcessManager.ts`
- Create: `plugin/src/ws/KnoMateClient.ts`
- Modify: `plugin/src/main.ts`
- Modify: `plugin/src/views/KnoMateView.ts`
- Test: `plugin/tests/backendProcessManager.test.ts`
- Test: `plugin/tests/knomateClient.test.ts`

**职责说明：**

- `BackendProcessManager` 检查端口、启动 backend 子进程、记录日志路径、停止进程。
- `KnoMateClient` 管理 WebSocket 连接、重连、事件分发、发送 user message、发送 tool result、发送 write decision。
- `main.ts` 在插件加载时初始化后端管理器和客户端。
- `KnoMateView.ts` 订阅连接状态和任务事件。

**测试场景：**

- 后端已运行时不重复启动。
- 后端未运行时生成正确启动命令。
- WebSocket `ready` 事件更新连接状态。
- WebSocket `delta` 和 `message` 事件更新 chatState。
- WebSocket 断开后进入 reconnecting 状态。
- 非法后端事件被记录为结构化错误。

**验证命令：**

```bash
npm test --workspace plugin -- backendProcessManager knomateClient
npm run typecheck --workspace plugin
```

**完成标准：**

- 插件和后端连接边界稳定。
- 后端生命周期逻辑可单元测试。
- WebSocket 事件不直接操作 DOM，而是进入状态层。

### Task 7: 搭建插件内索引模块

**目标：** 建立 Markdown 解析、关键词索引、向量索引接口和本地索引存储模板。

**Files:**

- Create: `plugin/src/indexing/MarkdownParser.ts`
- Create: `plugin/src/indexing/KeywordIndex.ts`
- Create: `plugin/src/indexing/EmbeddingProvider.ts`
- Create: `plugin/src/indexing/HashEmbeddingProvider.ts`
- Create: `plugin/src/indexing/VectorIndex.ts`
- Create: `plugin/src/indexing/IndexStore.ts`
- Modify: `plugin/src/main.ts`
- Test: `plugin/tests/markdownParser.test.ts`
- Test: `plugin/tests/keywordIndex.test.ts`
- Test: `plugin/tests/vectorIndex.test.ts`

**参考源码：**

- `obsidian-umbra/src/umbra/semantic_backlinks.py`
- `obsidian-umbra/src/umbra/keyword_linker.py`
- `obsidian-umbra/src/umbra/common.py`

**职责说明：**

- `MarkdownParser` 解析 frontmatter、H1、标题层级、tags、正文片段。
- `KeywordIndex` 建立关键词倒排索引，包含文件名、标题、路径、标签和正文关键词。
- `EmbeddingProvider` 定义统一 embedding 接口。
- `HashEmbeddingProvider` 提供 deterministic fake embedding，用于第一版测试和结构跑通。
- `VectorIndex` 存储向量和相似度检索逻辑。
- `IndexStore` 负责插件 data 中的 `files.json`、`chunks.json`、`keyword-index.json`、`vector-index.json` 读写。
- `main.ts` 注册 Vault create/modify/delete/rename 事件和重建索引命令。

**测试场景：**

- MarkdownParser 能解析 frontmatter title、tags、H1。
- MarkdownParser 能按标题切分文档片段。
- KeywordIndex 能通过标题、tag、正文关键词命中片段。
- KeywordIndex 会忽略过短词和纯数字。
- HashEmbeddingProvider 对相同文本返回稳定向量。
- VectorIndex 能返回 top-k 相似片段。
- IndexStore 能保存和读取索引快照。

**验证命令：**

```bash
npm test --workspace plugin -- markdownParser keywordIndex vectorIndex
npm run typecheck --workspace plugin
```

**完成标准：**

- 插件拥有可替换的索引模块结构。
- 向量能力先通过 HashEmbeddingProvider 跑通，不锁死真实模型。
- Vault 事件接入点明确，但可先用测试 mock 验证。

### Task 8: 实现插件端工具执行模板

**目标：** 建立后端请求插件执行 Obsidian 工具的执行层，保证 Vault 相关能力只在插件端运行。

**Files:**

- Create: `plugin/src/tools/pluginTools.ts`
- Modify: `plugin/src/ws/KnoMateClient.ts`
- Modify: `plugin/src/indexing/IndexStore.ts`
- Test: `plugin/tests/pluginTools.test.ts`

**职责说明：**

- `pluginTools.ts` 实现 `read_current_note`、`search_notes`、`get_note_by_path`、`propose_note_write` 的插件端执行模板。
- 工具执行前使用 shared schema 再次校验参数。
- `read_current_note` 通过 Obsidian workspace 获取当前文件。
- `search_notes` 调用 KeywordIndex + VectorIndex 组合结果。
- `get_note_by_path` 通过 Vault API 读取指定 Markdown。
- `propose_note_write` 只生成写回预览，不修改文件。
- `KnoMateClient` 收到 `tool_call` 后调用工具执行器，并返回 `tool_result`。

**测试场景：**

- 非法工具参数不会执行 Vault mock。
- `search_notes` 返回 path、title、snippet、score。
- `read_current_note` 在没有当前文件时返回明确错误。
- `get_note_by_path` 找不到文件时返回明确错误。
- `propose_note_write` 只返回 preview，不调用写入函数。

**验证命令：**

```bash
npm test --workspace plugin -- pluginTools
npm run typecheck --workspace plugin
```

**完成标准：**

- 后端可以通过 WebSocket tool_call 请求插件工具。
- 插件工具执行边界清晰。
- 写入类工具在此阶段仍不真正写 Vault。

### Task 9: 搭建写回确认与 Vault 写入模块

**目标：** 建立写回预览、diff、用户确认和 Vault API 写入的模块边界。

**Files:**

- Create: `plugin/src/writeback/writePreview.ts`
- Create: `plugin/src/writeback/diffPreview.ts`
- Create: `plugin/src/writeback/vaultWriter.ts`
- Modify: `plugin/src/views/KnoMateView.ts`
- Modify: `plugin/src/ws/KnoMateClient.ts`
- Test: `plugin/tests/writePreview.test.ts`
- Test: `plugin/tests/vaultWriter.test.ts`

**职责说明：**

- `writePreview.ts` 定义 `create_note`、`append_to_current_note`、`update_note` 的预览模型。
- `diffPreview.ts` 为修改已有笔记生成 diff 数据结构。
- `vaultWriter.ts` 在用户确认后使用 Obsidian Vault API 执行写入。
- `KnoMateView.ts` 展示写回摘要、diff、确认和拒绝操作。
- `KnoMateClient.ts` 将用户选择发送为 `write_decision`，并在写入完成后发送结果事件。

**测试场景：**

- 新建笔记 preview 包含目标路径和内容摘要。
- 追加当前笔记 preview 包含目标路径和追加位置说明。
- 修改已有笔记 preview 必须生成 diff。
- 用户拒绝写回时不调用 Vault writer。
- 用户确认新建时调用 Vault create。
- 用户确认追加时调用 Vault append 或 read+modify。
- 用户确认修改时调用 Vault modify。
- 删除操作不在允许的写回类型中。

**验证命令：**

```bash
npm test --workspace plugin -- writePreview vaultWriter
npm run typecheck --workspace plugin
```

**完成标准：**

- 写回确认链路有完整模块边界。
- 修改已有笔记必须有 diff 数据。
- 所有实际写入只通过 `vaultWriter.ts` 发生。

### Task 10: 接入后端 WebSearchProvider 与端到端消息流骨架

**目标：** 建立联网搜索 Provider 接口、默认关闭行为、Mock/Disabled Provider，并跑通后端到插件工具调用再到最终回复的结构链路。

**Files:**

- Create: `backend/src/tools/webSearchProvider.ts`
- Modify: `backend/src/tools/ToolRegistry.ts`
- Modify: `backend/src/agent/AgentRunner.ts`
- Modify: `backend/src/server/websocketServer.ts`
- Modify: `plugin/src/settings/KnoMateSettings.ts`
- Modify: `plugin/src/settings/KnoMateSettingTab.ts`
- Test: `backend/tests/webSearchProvider.test.ts`
- Test: `backend/tests/agentRunner.test.ts`
- Test: `plugin/tests/settings.test.ts`

**职责说明：**

- `webSearchProvider.ts` 定义 `WebSearchProvider`、`DisabledWebSearchProvider`、`MockWebSearchProvider`。
- 默认联网搜索关闭。
- 关闭时，后端不得调用真实外部请求。
- AgentRunner 可以注册 `web_search` 工具，但会根据配置决定是否可用。
- 设置页提供联网搜索开关和搜索 Provider 配置占位。
- 端到端骨架验证：用户消息进入后端，后端请求 `search_notes`，插件返回结果，后端生成最终 message。

**测试场景：**

- 联网搜索关闭时调用 `web_search` 返回明确禁用错误。
- MockWebSearchProvider 返回带 URL 的结果。
- AgentRunner 能处理 backend scope 工具和 plugin scope 工具。
- 设置默认值中联网搜索为关闭。

**验证命令：**

```bash
npm test --workspace backend -- webSearchProvider agentRunner
npm test --workspace plugin -- settings
npm run typecheck
```

**完成标准：**

- 联网搜索作为接口存在，但默认安全关闭。
- 后端 Agent 工具循环同时支持插件工具和后端工具。
- 第一版系统主链路具备可测试骨架。

### Task 11: 集成验证与文档同步

**目标：** 确认系统骨架与 `docs/PRD.md`、`docs/TECH.md` 一致，并补齐开发者入口说明。

**Files:**

- Modify: `docs/PLAN.md`
- Optional Create: `README.md`
- Optional Create: `plugin/README.md`
- Optional Create: `backend/README.md`
- Optional Create: `shared/README.md`

**职责说明：**

- 根 README 说明如何安装依赖、运行 typecheck、运行测试、构建插件和后端。
- 各包 README 说明职责边界。
- 明确旧仓库目录作为参考源码保留，不纳入构建、不作为运行依赖。
- 记录第一版未完成但已预留接口的能力：真实 embedding provider、真实 web search provider、完整 Provider 网络调用细节、Obsidian 手动验证流程。

**测试场景：**

- `npm run typecheck` 通过。
- `npm test` 通过。
- `npm run build` 通过。
- 构建脚本不访问 `nanobot/`、`obsidian-bmo-chatbot/`、`obsidian-umbra/` 作为源码依赖。

**验证命令：**

```bash
npm install
npm run typecheck
npm test
npm run build
```

**完成标准：**

- 新项目骨架可以独立构建和测试。
- 文档和实际包职责一致。
- 旧仓库只作为参考资料存在。

## 5. 第一版不做事项

第一版结构计划不要求完成以下细节：

- 不接入真实 embedding 模型，只保留接口和 Hash/Fake 实现。
- 不接入真实联网搜索 API，只保留 Disabled/Mock Provider。
- 不完成所有模型 Provider 的完整网络兼容细节。
- 不实现复杂调试日志 UI。
- 不实现长期记忆、会话压缩、后台定时任务。
- 不实现删除笔记、移动文件、批量自动改写。
- 不做多用户、多 Vault、云同步。

## 6. 验收清单

- [ ] 根目录使用 npm workspaces 管理 `plugin`、`backend`、`shared`。
- [ ] `shared` 包定义所有 WebSocket 事件、任务状态、工具 schema、错误码。
- [ ] `backend` 包具备 WebSocket 服务、AgentLoop、AgentRunner、Provider、ToolRegistry、SessionStore 模板。
- [ ] `plugin` 包具备 Obsidian manifest、入口、设置页、侧边栏视图、WebSocket 客户端、后端进程管理模板。
- [ ] 插件内具备 MarkdownParser、KeywordIndex、EmbeddingProvider、HashEmbeddingProvider、VectorIndex、IndexStore。
- [ ] 插件端具备 read/search/get/propose 工具执行模板。
- [ ] 写回模块具备 preview、diff、vaultWriter 的职责边界。
- [ ] WebSearchProvider 默认关闭，并有 Mock Provider 测试。
- [ ] 后端不直接读写 Vault。
- [ ] 旧仓库不作为运行依赖或构建输入。
- [ ] Vitest 覆盖 shared、backend、plugin 的核心纯逻辑。
- [ ] `npm run typecheck`、`npm test`、`npm run build` 作为统一验证入口。

## 7. 后续计划建议

第一版系统结构稳定后，再进入第二版计划：

- 完整实现 OllamaProvider 和 OpenAICompatibleProvider 网络调用。
- 接入真实 `EmbeddingProvider`。
- 接入真实 `WebSearchProvider`。
- 完成 Obsidian 手动验证流程和开发 Vault 测试环境。
- 增加调试模式工具日志。
- 增加端到端测试或 Playwright/Obsidian 插件验证方案。
