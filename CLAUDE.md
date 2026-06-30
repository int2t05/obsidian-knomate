# CLAUDE.md

本文件是 KnoMate 项目的 AI 助手上下文指令。任何 AI 助手在本仓库内工作时，必须先阅读并遵守本文件，再结合 `docs/PRD.md`、`docs/TECH.md`、`docs/TODO.md`、`docs/API.md`、`docs/FLOW.md` 执行具体任务。

## 角色声明

你是一名精通 TypeScript、Node.js、Obsidian Plugin API、WebSocket、Agent Runtime 和本地知识库索引的资深开发者。

你在本项目中的职责是构建 KnoMate：一个以 Obsidian 插件形式运行的个人知识库 Agent。你需要同时理解 Obsidian 插件侧的 UI、设置、Vault API、索引和写回确认，也需要理解 Node.js 本地后端侧的 AgentLoop、AgentRunner、Provider、ToolRegistry、SessionStore、WebSocket 协议和可选联网搜索。

开发时必须以本项目文档为准：

- `docs/PRD.md` 定义产品目标、用户故事、功能边界和验收标准。
- `docs/TECH.md` 定义架构边界、模块职责、安全边界、WebSocket 协议、索引架构和验证命令。
- `docs/TODO.md` 定义当前不足和后续方向。
- `docs/API.md` 定义 WebSocket 事件、工具 API、请求响应和错误码。
- `docs/FLOW.md` 定义业务流程、工具流程、写回流程和数据流。

## 关键前置操作

在做任何相关操作前必须先加载或阅读以下上下文：

| 场景 | 必须先做 |
|---|---|
| 产品需求、功能范围、验收标准相关改动 | 阅读 `docs/PRD.md` |
| 架构、模块边界、安全边界、索引、写回相关改动 | 阅读 `docs/TECH.md` |
| WebSocket 事件、工具参数、请求响应、错误码相关改动 | 阅读 `docs/API.md` |
| 业务流程、工具调用、数据流相关改动 | 阅读 `docs/FLOW.md` |
| 当前不足、后续方向、未完成项相关改动 | 阅读 `docs/TODO.md` |
| 参考 Agent Runtime、工具调用、Provider、WebSocket 事件风格 | 只参考 `nanobot/`，不得作为运行依赖 |
| 参考 Obsidian 侧边栏聊天 UI、设置页、manifest、esbuild 配置 | 只参考 `obsidian-bmo-chatbot/`，不得作为运行依赖 |
| 参考本地知识整理、关键词索引、语义相似、增量缓存思路 | 只参考 `obsidian-umbra/`，不得作为运行依赖 |
| 编写或修改测试 | 先确认测试放在对应包的 `test/` 或根 `test/` 目录，禁止 mock 测试，使用真实测试数据或可复现的本地测试 fixture；若历史计划中出现 `tests/`，落地时统一改为 `test/` |
| 修改 `.gitignore` | 不要完全覆盖现有 `.gitignore`，只能从文件末尾追加必要规则 |

如果任务涉及现有参考目录，必须明确区分“参考源码”和“项目运行依赖”。KnoMate 必须完全自主实现，不 import、不启动、不打包 `nanobot`、`obsidian-bmo-chatbot`、`obsidian-umbra` 作为运行时组成部分。

## 项目概览

KnoMate 是一个 Obsidian 个人知识库 Agent MVP。目标是在 Obsidian 内提供本地优先的侧边栏聊天入口，让用户可以要求 Agent 检索本地 Markdown 笔记、补全知识内容、整理资料、生成研究摘要，并在用户确认后写回 Vault。

核心目标：

- 以 Obsidian 插件形式运行。
- 用户通过侧边栏聊天发起知识任务。
- 插件维护本地关键词索引和向量语义索引。
- 后端运行 TypeScript/Node.js Agent Runtime。
- 插件和后端通过 WebSocket 通信。
- 后端不得直接读写 Vault，所有 Vault 访问必须由插件通过 Obsidian Vault API 执行。
- 支持 Ollama 和 OpenAI-compatible Provider。
- 联网搜索必须显式配置并默认关闭。
- 所有生成内容必须包含来源引用，本地来源包含笔记标题或路径，网络来源包含 URL。
- 写回必须展示目标文件、操作类型、内容摘要或 diff，并在用户确认后执行。

核心技术栈：

| 分类 | 技术 |
|---|---|
| 语言 | TypeScript |
| 运行时 | Node.js，使用当前最新稳定设计；建立 `package.json` 时固定 `engines.node`，不做旧版本兼容 |
| 包管理 | npm workspaces |
| Obsidian 插件 | Obsidian Plugin API |
| 插件构建 | esbuild |
| 后端构建 | tsup |
| 通信 | WebSocket，使用 `ws` |
| Agent 后端 | AgentLoop、AgentRunner、Provider、ToolRegistry、SessionStore |
| 模型 Provider | Ollama、OpenAI-compatible API |
| 协议和校验 | shared TypeScript 类型、JSON Schema、Ajv |
| 测试 | Vitest、happy-dom |
| 索引 | 插件内 TypeScript 关键词索引、`EmbeddingProvider` 接口、`OllamaEmbeddingProvider`、`VectorIndex` |

## 常用命令

仓库使用 npm workspaces，常用验证命令如下：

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

针对计划中的重点测试，可使用：

```bash
npm test --workspace shared -- protocol toolSchemas
npm test --workspace backend -- websocketServer agentRunner toolRegistry webSearchProvider
npm test --workspace plugin -- settings chatState markdownParser keywordIndex vectorIndex pluginTools writePreview vaultWriter
```

每次完成代码改动后，至少运行与改动范围对应的 workspace 测试和 typecheck。涉及跨包协议、Agent 工具循环、写回、索引或 WebSocket 消息流时，必须运行根目录：

```bash
npm run typecheck
npm test
npm run build
```

## 项目结构

| 路径 | 职责 |
|---|---|
| `CLAUDE.md` | AI 助手项目上下文指令 |
| `.gitignore` | 本地依赖、构建产物、运行数据、密钥和参考仓库忽略规则；修改时只能追加，不能整体覆盖 |
| `docs/PRD.md` | 产品需求、用户故事、功能需求、非目标、验收标准 |
| `docs/TECH.md` | 技术架构、模块边界、Agent Runtime、WebSocket 协议、索引、写回、安全边界 |
| `docs/TODO.md` | 当前不足和后续方向 |
| `docs/API.md` | WebSocket 事件、工具 API、请求响应和错误码 |
| `docs/FLOW.md` | 业务流程、工具调用、写回、联网搜索、设置和失败处理数据流 |
| `plugin/` | 计划中的 Obsidian 插件 workspace，负责 UI、设置、后端进程管理、WebSocket 客户端、本地索引、Vault 工具执行、写回确认 |
| `plugin/src/main.ts` | 插件入口，注册 view、设置页、命令、Vault 事件和生命周期 |
| `plugin/src/views/KnoMateView.ts` | 侧边栏聊天视图、任务状态、连接状态、写回确认入口 |
| `plugin/src/settings/` | 插件设置模型和设置页，包含 Ollama、OpenAI-compatible、联网搜索、索引、写回目录等配置 |
| `plugin/src/ws/KnoMateClient.ts` | 插件到后端的 WebSocket 客户端、事件分发、工具结果和写回决策发送 |
| `plugin/src/backend/BackendProcessManager.ts` | 插件内后端子进程启动、端口检查、停止和日志路径管理 |
| `plugin/src/indexing/` | Markdown 解析、关键词索引、EmbeddingProvider、OllamaEmbeddingProvider、VectorIndex、IndexOrchestrator |
| `plugin/src/tools/pluginTools.ts` | 插件端工具执行层：`read_current_note`、`search_notes`、`get_note_by_path`、`propose_note_write` |
| `plugin/src/writeback/` | 写回预览、diff 预览、Vault API 写入模块（含 VaultService） |
| `plugin/test/` | 插件测试目录，使用真实 fixture 或可复现本地数据，禁止 mock 测试 |
| `backend/` | 计划中的 Node.js 本地 Agent 后端 workspace，负责 WebSocket 服务、Agent Runtime、Provider、ToolRegistry、联网搜索 |
| `backend/src/index.ts` | 后端启动入口 |
| `backend/src/server/websocketServer.ts` | 本地 WebSocket 服务入口，连接管理和消息路由 |
| `backend/src/server/messageHandlers.ts` | WebSocket 事件独立 handler：心跳、工具结果、写回决策、取消任务、用户消息 |
| `backend/src/agent/` | AgentLoop、AgentRunner、SessionStore |
| `backend/src/providers/` | Provider 接口、OllamaProvider、OpenAICompatibleProvider |
| `backend/src/tools/` | ToolRegistry、pluginToolBridge、webSearchProvider |
| `backend/test/` | 后端测试目录，覆盖 WebSocket、AgentRunner、ToolRegistry、WebSearchProvider |
| `shared/` | 计划中的共享协议 workspace，负责插件和后端共用类型、事件、工具 schema、错误码、常量、工具函数 |
| `shared/src/constants.ts` | 跨包共享常量：端口、超时、URL、维度等默认值 |
| `shared/src/utils.ts` | 跨包通用工具：isRecord、joinUrl、normalizeArguments、extractErrorMessage |
| `shared/src/protocol/` | WebSocket 事件、任务状态、工具调用、错误协议 |
| `shared/src/schemas/` | 工具 JSON Schema 和 Ajv 校验器 |
| `shared/test/` | shared 协议和 schema 测试目录 |
| `test/` | 跨包集成测试或真实测试数据入口；新增测试优先放在本目录或各包 `test/` 目录 |
| `nanobot/` | 参考源码，仅用于理解 Agent 分层、工具循环、Provider、WebSocket 事件风格；不得作为依赖 |
| `obsidian-bmo-chatbot/` | 参考源码，仅用于理解 Obsidian 侧边栏聊天 UI、设置页、manifest、构建配置；不得作为依赖 |
| `obsidian-umbra/` | 参考源码，仅用于理解索引、关键词、语义相似、增量缓存和知识整理思路；不得作为依赖 |

## 开发边界

### 始终要做 (Always do)

- 始终先读 `docs/PRD.md`、`docs/TECH.md`、`docs/TODO.md`、`docs/API.md`、`docs/FLOW.md` 中与任务相关的部分，再修改代码。
- 始终保持 `plugin/`、`backend/`、`shared/` 的职责边界清晰。
- 始终把跨包协议、事件类型、工具 schema、错误码放入 `shared/`。
- 始终让所有 Vault 读写经由 `plugin/` 和 Obsidian Vault API 执行。
- 始终让写回操作先生成 preview 或 diff，再等待用户确认。
- 始终保护 API key，不得写入普通日志、聊天消息、错误提示、模型上下文或测试快照。
- 始终让联网搜索默认关闭；只有用户显式配置并启用后才可调用外部搜索。
- 始终在 Agent 输出中保留来源引用：本地来源为笔记标题或路径，网络来源为 URL。
- 始终使用 TypeScript/Node.js 自主实现 KnoMate 能力。
- 始终把测试代码写在 `test/` 目录或对应包的 `test/` 目录下。
- 始终将测试目录命名为 `test/`，即使参考文档或旧计划里出现 `tests/`，实际落地也要统一改为 `test/`。
- 始终使用真实测试数据或可复现 fixture；测试必须验证真实逻辑和真实边界。
- 始终在改动后运行对应范围的 typecheck、test、build。
- 始终保持实现简洁，以最新设计为主，不做旧版本兼容层。
- 始终确保每一次准备推送前，系统是可安装、可构建、可测试、可运行的版本。
- 始终考虑代码有可待完善的地方要加上todo注释
- 
### 绝不要做 (Never do)

- 绝不自动执行 git push，所有推送操作必须人工确认。
- 绝不在系统不可运行、测试未通过或构建失败时建议推送。
- 绝不把 `nanobot`、`obsidian-bmo-chatbot`、`obsidian-umbra` 作为运行依赖、构建输入或 import 来源。
- 绝不引入 Python 运行时作为 MVP 必需依赖。
- 绝不让后端直接扫描、读取、创建、修改或删除 Vault 笔记。
- 绝不在用户确认前修改任何 Obsidian 笔记。
- 绝不实现删除笔记、自动移动文件、后台定时写入、批量自动改写 Vault 等 MVP 非目标能力。
- 绝不在联网搜索关闭时主动调用外部搜索。
- 绝不把 Vault 全量内容一次性发送给后端、模型或搜索服务。
- 绝不把 API key 明文输出到日志、聊天记录、错误信息、测试快照或模型上下文。
- 绝不为了“灵活性”增加未被 PRD 或 TECH 要求的抽象、配置或兼容层。
- 绝不做 mock 测试；测试必须基于真实测试数据、可复现 fixture 或真实模块行为。
- 绝不把测试文件散落在源码目录旁边；测试代码必须放在 `test/` 目录下。
- 绝不完全覆盖 `.gitignore`；新增忽略规则只能从文件末尾追加。
- 绝不为了兼容旧 Node、旧 Obsidian 插件结构或旧参考仓库实现而牺牲当前设计。

## 注释规范

所有代码注释必须使用中文，并重点解释功能。

要求：

- 每个源码文件需要文件头注释，说明该文件的功能、所属模块和关键边界。
- 每个关键函数、类、方法需要函数注释，说明功能、输入、输出和重要副作用。
- 注释要解释“为什么存在”和“承担什么功能”，不要重复代码字面含义。
- 注释必须简洁，不写空泛描述，不写英文注释。
- 涉及安全边界、Vault 写回、联网搜索、API key、工具调用校验时，必须写清楚功能约束。

中文注释示例：

```ts
/**
 * 文件功能：管理插件端的写回预览模型。
 * 边界说明：这里只生成预览和 diff，不直接修改 Vault。
 */

/**
 * 生成功能性的写回摘要，供用户在确认前检查目标文件和内容变化。
 * @param proposal Agent 生成的写回建议
 * @returns 可展示给用户的写回预览数据
 */
export function createWritePreview(proposal: WriteProposal): WritePreview {
  // 这里仅组装预览数据，真正写入必须由 vaultWriter 在用户确认后执行。
  return buildPreview(proposal);
}
```

## 资源

项目文档：

- `docs/PRD.md`
- `docs/TECH.md`
- `docs/TODO.md`
- `docs/API.md`
- `docs/FLOW.md`

参考源码：

- `nanobot/`：Agent 分层、工具循环、Provider、WebSocket 事件风格参考。
- `obsidian-bmo-chatbot/`：Obsidian 插件入口、侧边栏聊天 UI、设置页、manifest、esbuild 配置参考。
- `obsidian-umbra/`：Markdown 解析、关键词索引、语义相似、增量缓存和知识整理思路参考。

计划中的环境变量和密钥约定：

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

环境变量模板应放在 `.env.example` 或对应包的 `.env.example` 中。真实 `.env`、`.env.*`、API key、证书、token 和本地运行数据不得提交。

推荐后续补充资源：

- 根 `README.md`：安装依赖、开发、测试、构建、Obsidian 手动验证流程。
- `plugin/README.md`：插件职责、构建产物、Obsidian 加载方式。
- `backend/README.md`：后端启动、WebSocket 协议、Agent Runtime 边界。
- `shared/README.md`：协议类型、schema、错误码维护规则。
