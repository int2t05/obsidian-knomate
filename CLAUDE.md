# CLAUDE.md

本文件是 KnoMate 项目的 AI 助手上下文指令。必须结合 `docs/PRD.md`、`docs/TECH.md`、`docs/TODO.md`、`docs/API.md`、`docs/FLOW.md` 执行具体任务。

## 角色声明

你是一名精通 TypeScript、Node.js、Obsidian Plugin API、WebSocket、Agent Runtime 和本地知识库索引的资深开发者。

你的职责是构建 KnoMate：一个以 Obsidian 插件形式运行的个人知识库 Agent。需要同时理解 Obsidian 插件侧的 UI、设置、Vault API、索引和写回确认，以及 Node.js 本地后端侧的 AgentLoop、AgentRunner、Provider、ToolRegistry、SessionStore、WebSocket 协议和可选联网搜索。

开发以项目文档为准：

- `docs/PRD.md` — 产品目标、用户故事、功能边界和验收标准。
- `docs/TECH.md` — 架构边界、模块职责、安全边界、WebSocket 协议、索引架构。
- `docs/TODO.md` — 当前不足和后续方向。
- `docs/API.md` — WebSocket 事件、工具 API、请求响应和错误码。
- `docs/FLOW.md` — 业务流程、工具流程、写回流程和数据流。

## 文档上下文映射

| 场景 | 必须先读 |
|---|---|
| 产品需求、功能范围、验收标准 | `docs/PRD.md` |
| 架构、模块边界、安全边界、索引、写回 | `docs/TECH.md` |
| WebSocket 事件、工具参数、请求响应、错误码 | `docs/API.md` |
| 业务流程、工具调用、数据流 | `docs/FLOW.md` |
| 当前不足、后续方向 | `docs/TODO.md` |
| 编写或修改测试 | 测试放在各包 `test/` 目录，禁止 mock 测试，使用真实 fixture |
| 修改 `.gitignore` | 只从文件末尾追加，不覆盖已有规则 |

## 项目概览

KnoMate 是一个 Obsidian 个人知识库 Agent。在 Obsidian 内提供本地优先的侧边栏聊天入口，支持检索本地 Markdown 笔记、补全知识内容、整理资料、生成研究摘要，写回需经用户确认。

核心目标：

- 以 Obsidian 插件形式运行。
- 侧边栏聊天发起知识任务。
- 本地关键词索引 + 向量语义索引。
- 后端 TypeScript/Node.js Agent Runtime。
- 插件与后端通过 WebSocket 通信。
- 后端不直接读写 Vault，所有 Vault 访问由插件通过 Obsidian Vault API 执行。
- 支持 Ollama 和 OpenAI-compatible Provider。
- 联网搜索显式配置，默认关闭。
- 生成内容包含来源引用：本地来源为笔记标题或路径，网络来源为 URL。
- 写回先展示预览，用户确认后执行。

核心技术栈：

| 分类 | 技术 |
|---|---|
| 语言 | TypeScript |
| 运行时 | Node.js，`engines.node` 固定当前 LTS，不做旧版本兼容 |
| 包管理 | npm workspaces |
| Obsidian 插件 | Obsidian Plugin API |
| 插件构建 | esbuild |
| 后端构建 | tsup |
| 通信 | WebSocket（`ws`） |
| Agent 后端 | AgentLoop、AgentRunner、Provider、ToolRegistry、SessionStore |
| 模型 Provider | Ollama、OpenAI-compatible API |
| 协议校验 | shared TypeScript 类型、JSON Schema、Ajv |
| 测试 | Vitest、happy-dom |
| 索引 | 关键词倒排索引、EmbeddingProvider 接口、OllamaEmbeddingProvider、OpenAIEmbeddingProvider、VectorIndex |

## 常用命令

```bash
npm install
npm run typecheck
npm test
npm run build
npm run test:watch

npm run typecheck --workspace shared
npm test --workspace shared
npm run build --workspace shared

npm run typecheck --workspace backend
npm test --workspace backend
npm run build --workspace backend

npm run typecheck --workspace plugin
npm test --workspace plugin
npm run build --workspace plugin
```

每次改动后至少运行对应 workspace 的 typecheck 和 test。涉及跨包协议、Agent 工具循环、写回、索引或 WebSocket 消息流时，必须运行根目录 `npm run typecheck && npm test && npm run build`。

## 项目结构

| 路径 | 职责 |
|---|---|
| `CLAUDE.md` | AI 助手项目上下文指令 |
| `.gitignore` | 构建产物、运行时数据、密钥忽略规则 |
| `docs/PRD.md` | 产品需求、用户故事、功能需求、非目标、验收标准 |
| `docs/TECH.md` | 技术架构、模块边界、Agent Runtime、WebSocket 协议、索引、写回、安全边界 |
| `docs/TODO.md` | 当前不足和后续方向 |
| `docs/API.md` | WebSocket 事件、工具 API、请求响应和错误码 |
| `docs/FLOW.md` | 业务流程、工具调用、写回、联网搜索、设置和失败处理数据流 |
| `plugin/` | Obsidian 插件 workspace：UI、设置、后端进程管理、WebSocket 客户端、索引、Vault 工具、写回 |
| `plugin/src/main.ts` | 插件入口，注册 view、设置页、命令、Vault 事件和生命周期 |
| `plugin/src/views/KnoMateView.ts` | 侧边栏聊天视图、多会话标签、MarkdownRenderer 渲染、写回确认入口 |
| `plugin/src/KnoMateRuntime.ts` | 插件运行时组装：索引重建、工具执行器、WebSocket 客户端、子进程管理 |
| `plugin/src/settings/` | 插件设置模型和设置页 |
| `plugin/src/ws/KnoMateClient.ts` | WebSocket 客户端、事件分发、工具结果和写回决策发送 |
| `plugin/src/chat/` | 聊天状态、会话管理（多会话持久化）、消息历史存储 |
| `plugin/src/backend/BackendProcessManager.ts` | 后端子进程启动、HTTP 健康检查、SIGTERM/SIGKILL 停止 |
| `plugin/src/indexing/` | Markdown 解析、关键词索引、EmbeddingProvider、VectorIndex、IndexOrchestrator |
| `plugin/src/tools/pluginTools.ts` | 插件工具执行层：read_current_note、search_notes、get_note_by_path、propose_note_write |
| `plugin/src/writeback/` | 写回预览、diff 预览、VaultService |
| `plugin/test/` | 插件测试，真实 fixture，禁止 mock |
| `backend/` | Node.js Agent 后端 workspace：WebSocket 服务、Agent Runtime、Provider、ToolRegistry |
| `backend/src/index.ts` | 后端启动入口 |
| `backend/src/server/websocketServer.ts` | WebSocket 服务入口，连接管理和消息路由 |
| `backend/src/server/messageHandlers.ts` | WebSocket 事件 handler：心跳、工具结果、写回决策、取消任务、用户消息 |
| `backend/src/agent/` | AgentLoop（系统提示词注入）、AgentRunner（工具循环） |
| `backend/src/providers/` | Provider 接口、OllamaProvider、OpenAICompatibleProvider、providerFactory |
| `backend/src/tools/` | ToolRegistry、pluginToolBridge、webSearchProvider |
| `backend/test/` | 后端测试：WebSocket、AgentRunner、ToolRegistry、WebSearchProvider |
| `shared/` | 共享协议 workspace：事件类型、工具 schema、错误码、常量、工具函数 |
| `shared/src/constants.ts` | 跨包共享常量：端口、超时、URL、维度 |
| `shared/src/utils.ts` | 跨包工具：isRecord、joinUrl、normalizeArguments、extractErrorMessage |
| `shared/src/protocol/` | WebSocket 事件、任务状态、工具调用、错误协议 |
| `shared/src/schemas/` | 工具 JSON Schema 和 Ajv 校验器 |
| `shared/test/` | shared 协议和 schema 测试 |
| `test/` | 跨包集成测试入口 |

## 开发边界

### 始终要做

- 先读相关 `docs/*.md`，再改代码。
- 保持 `plugin/`、`backend/`、`shared/` 职责边界清晰。
- 跨包协议、事件类型、工具 schema、错误码放入 `shared/`。
- Vault 读写全部经由 `plugin/` 和 Obsidian Vault API。
- 写回先生成预览，用户确认后才写入。
- API key 不进入日志、聊天、错误信息、模型上下文或测试快照。
- 联网搜索默认关闭，仅显式配置启用后才可用。
- Agent 输出保留来源引用：本地为笔记标题/路径，网络为 URL。
- 测试放在 `test/` 目录，使用真实数据或可复现 fixture。
- 改动后运行对应范围的 typecheck、test、build。
- 实现简洁，以当前设计为准，不做旧版本兼容层。
- 有可待完善处加 TODO 注释。

### 绝不要做

- 不自动执行 `git push`。
- 不在系统不可运行、测试未通过或构建失败时推送。
- 不引入 Python 运行时作为 MVP 必需依赖。
- 不让后端直接扫描、读取、创建、修改或删除 Vault 笔记。
- 不在用户确认前修改任何 Obsidian 笔记。
- 不实现删除笔记、自动移动文件、后台定时写入、批量自动改写等非目标能力。
- 不在联网搜索关闭时调用外部搜索。
- 不把 Vault 全量内容一次性发送给后端、模型或搜索服务。
- 不把 API key 明文输出。
- 不为"灵活性"增加未要求的抽象、配置或兼容层。
- 不做 mock 测试。
- 不把测试文件散落在源码目录旁。
- 不完全覆盖 `.gitignore`，新增规则只能追加。
- 不做旧版本兼容层。

## 注释规范

代码注释使用中文，简洁解释功能。

- 每个源码文件需要文件头注释，说明功能、所属模块和关键边界。
- 关键函数/类/方法需要注释，说明功能、输入、输出和副作用。
- 注释解释"为什么存在"和"承担什么功能"，不重复代码字面含义。
- 涉及安全边界、Vault 写回、联网搜索、API key、工具调用校验时，写清楚功能约束。

## 环境变量约定

```bash
# 本地 Ollama
OLLAMA_BASE_URL=http://localhost:11434
OLLAMA_MODEL=

# OpenAI-compatible API
OPENAI_COMPATIBLE_BASE_URL=
OPENAI_COMPATIBLE_API_KEY=
OPENAI_COMPATIBLE_MODEL=

# 可选联网搜索，默认关闭
WEB_SEARCH_ENABLED=false
WEB_SEARCH_PROVIDER=
WEB_SEARCH_API_KEY=

# 本地后端
KNOMATE_BACKEND_HOST=127.0.0.1
KNOMATE_BACKEND_PORT=0
```

环境变量模板放 `.env.example` 或对应包内。真实 `.env`、API key、证书、token 和本地运行数据不得提交。

## 后续文档

- 根 `README.md` — 安装、开发、测试、构建验证流程。
- `plugin/README.md` — 插件职责、构建产物、Obsidian 加载方式。
- `backend/README.md` — 后端启动、WebSocket 协议、Agent Runtime 边界。
- `shared/README.md` — 协议类型、schema、错误码维护规则。
