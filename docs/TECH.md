# TECH: KnoMate 技术架构设计

## 1. 背景与目标

KnoMate 是一个 Obsidian 插件形态的个人知识库 Agent。MVP 需要在 Obsidian 内提供侧边栏聊天、知识库检索、Agent 工具调用、可选联网搜索和写回确认能力。

本项目要求完全自主，不把 `nanobot`、`obsidian-bmo-chatbot`、`obsidian-umbra` 作为运行依赖。复用方式是吸收已有仓库的架构逻辑、模块边界和算法思想，并用 TypeScript/Node.js 在 KnoMate 内部重建。

核心架构目标：

- 插件负责 Obsidian 侧权限、UI、索引、确认和最终写回。
- Node.js 本地后端负责 Agent Runtime、模型调用、工具循环、联网搜索和任务状态。
- 插件自动启动本地后端，并通过 WebSocket 通信。
- 后端不得直接读写 Vault；所有 Vault 访问必须经插件执行。
- Agent 逻辑参考 `nanobot` 的 Loop/Runner/Provider/Tool/Session 分层。
- UI 与设置页参考 `obsidian-bmo-chatbot` 的插件结构。
- 索引和知识整理策略参考 `obsidian-umbra` 的增量缓存、关键词、语义相似、受保护区域规则。

## 2. 非功能要求

KnoMate MVP 是个人本地工具，不按 SaaS 或多用户服务设计。

- **可靠性**：写回操作必须可确认、可取消、失败可解释。
- **隐私**：Vault 内容默认不离开本机；联网搜索和云端模型必须由用户显式配置。
- **可恢复性**：后端崩溃不应破坏 Vault；插件应能重新连接或重启后端。
- **可维护性**：插件、后端、共享协议类型分包隔离，避免 UI 层承载 Agent 复杂度。
- **性能**：索引应增量更新；聊天输入不应被全量索引阻塞。
- **安装复杂度**：MVP 不依赖 Python，不要求用户安装 `nanobot` 或 `obsidian-umbra`。
- **并发范围**：按单用户、单 Vault、少量并发任务设计；不追求多用户高并发。

## 3. 总体架构

推荐单仓库多包结构：

```text
KnoMate/
  plugin/       Obsidian 插件，负责 UI、设置、索引、Vault 工具执行、写回确认
  backend/      Node.js 本地 Agent 后端，负责 Agent Runtime、Provider、Tool loop、WebSocket
  shared/       插件与后端共享的协议类型、事件定义、工具 schema、错误码
  docs/         PRD、TECH、后续 ADR/计划文档
```

高层组件关系：

```mermaid
flowchart LR
    User["用户"] --> Obsidian["Obsidian"]
    Obsidian --> Plugin["KnoMate Plugin\nUI / Settings / Index / Vault API"]
    Plugin <-->|WebSocket| Backend["KnoMate Backend\nNode.js Agent Runtime"]

    Backend --> Provider["Model Providers\nOllama / OpenAI-compatible"]
    Backend --> WebSearch["WebSearchProvider\n默认关闭"]

    Plugin --> IndexStore[("Plugin Data\nKeyword Index / Vector Cache / Sessions")]
    Plugin --> Vault[("Obsidian Vault\nMarkdown Notes")]

    Backend -. tool_call .-> Plugin
    Plugin -. tool_result .-> Backend

    Plugin -. write_preview / confirm .-> User
    Plugin -->|confirmed write| Vault
```

## 4. 模块边界

### 4.1 Plugin

职责：

- 渲染侧边栏聊天 UI。
- 管理插件设置：模型配置、后端端口、联网搜索开关、索引配置。
- 自动启动和监控 Node.js 后端。
- 维护 WebSocket 连接。
- 维护本地索引：关键词索引、向量索引、文件元数据、缓存。
- 监听 Vault 文件事件并增量更新索引。
- 执行所有 Obsidian 相关工具：读取当前笔记、检索笔记、生成写回预览、最终写入。
- 展示任务阶段状态。
- 展示写回确认和 diff。
- 使用 Obsidian Vault API 执行新建、追加、修改。

明确不做：

- 不直接实现完整 AgentRunner 模型工具循环。
- 不绕过 Obsidian Vault API 写文件。
- 不把 API key 明文写入聊天消息或日志。

### 4.2 Backend

职责：

- 启动本地 WebSocket 服务。
- 维护 Agent 会话和消息历史的运行态。
- 实现参考 `nanobot` 的 Agent 分层：
  - `AgentLoop`：处理一个用户任务的生命周期、状态发布、会话上下文。
  - `AgentRunner`：执行模型调用、工具调用、工具结果回填、最终回答。
  - `Provider`：封装 Ollama、OpenAI-compatible API。
  - `ToolRegistry`：注册工具、校验参数、分发工具调用。
  - `SessionStore`：维护后端运行期会话状态。
- 执行联网搜索工具。
- 生成写回建议，但不直接写 Vault。
- 通过 WebSocket 向插件发起 Obsidian 工具调用。

明确不做：

- 不直接扫描 Vault。
- 不直接读取、创建、修改、删除用户笔记。
- 不保存 Vault 索引。
- 不要求 Python 环境。
- 不依赖 `nanobot` 运行时。

### 4.3 Shared

职责：

- 定义 WebSocket 事件类型。
- 定义工具调用和工具结果协议。
- 定义工具 JSON Schema。
- 定义错误码、任务状态、写回操作类型。
- 保证插件和后端协议一致。

## 5. Agent Runtime 设计

Agent Runtime 用 TypeScript/Node.js 重建 `nanobot` 的核心逻辑，而不是直接依赖其 Python 模块。

核心循环：

```mermaid
sequenceDiagram
    participant UI as Plugin UI
    participant WS as WebSocket
    participant Loop as AgentLoop
    participant Runner as AgentRunner
    participant Model as Provider
    participant Tools as ToolRegistry
    participant Plugin as Plugin Tool Host

    UI->>WS: user_message
    WS->>Loop: start task
    Loop->>UI: task_status searching
    Loop->>Runner: run(messages, tools)
    Runner->>Model: chat(messages, tool schemas)
    Model-->>Runner: delta / tool_calls
    Runner->>Tools: validate tool_call
    alt Obsidian tool
        Tools->>Plugin: tool_call search_notes/read_current_note/write_proposal
        Plugin-->>Tools: tool_result
    else Backend tool
        Tools->>Tools: execute web_search
    end
    Tools-->>Runner: tool_result
    Runner->>Model: continue with tool_result
    Model-->>Runner: final answer
    Runner-->>Loop: result
    Loop-->>UI: message / write_preview
```

### 5.1 AgentLoop

负责产品层任务生命周期：

- 接收用户消息。
- 创建或恢复会话。
- 注入系统提示词和当前运行配置。
- 发布阶段状态。
- 调用 `AgentRunner`。
- 将最终回答、写回建议、错误事件发送给插件。

### 5.2 AgentRunner

负责模型层工具循环：

- 将 messages、工具 schema、模型配置发送给 Provider。
- 接收流式文本 delta。
- 解析模型返回的 tool calls。
- 通过 ToolRegistry 校验工具名和参数。
- 执行工具并把 tool result 追加回上下文。
- 限制最大循环次数，避免无限工具调用。
- 处理模型错误、超时、空回复和工具错误。

MVP 建议默认限制：

- 单任务最大工具循环：8 次。
- 单工具调用超时：30 秒。
- 单模型请求超时：120 秒。
- 单次返回给模型的检索片段：默认 top 8。

### 5.3 Provider

Provider 抽象参考 `nanobot.providers.base`，但只实现 MVP 必需能力。

第一版 Provider：

- `OllamaProvider`
- `OpenAICompatibleProvider`

Provider 必须统一输出：

- `content`
- `delta`
- `toolCalls`
- `finishReason`
- `usage`
- `error`

Provider 必须处理：

- 流式输出。
- 工具调用格式差异。
- API 超时。
- 可重试错误。
- 用户中断。

### 5.4 ToolRegistry

工具注册和参数校验参考 `nanobot.agent.tools` 的 schema 思路。

每个工具定义：

```ts
type ToolDefinition = {
  name: string;
  description: string;
  parameters: JsonSchema;
  scope: "plugin" | "backend";
  readOnly: boolean;
  requiresConfirmation: boolean;
};
```

执行规则：

- 后端收到 tool call 后必须先做 JSON Schema 校验。
- 插件执行 Obsidian 工具前必须再次校验。
- 未注册工具直接拒绝。
- 写入类工具不得直接执行，只能生成 `write_preview`。

## 6. 工具设计

MVP 内置工具：

| 工具 | 执行方 | 读写 | 确认 | 说明 |
|---|---|---:|---:|---|
| `read_current_note` | Plugin | 读 | 否 | 读取当前打开笔记上下文 |
| `search_notes` | Plugin | 读 | 否 | 基于关键词和向量索引检索笔记片段 |
| `get_note_by_path` | Plugin | 读 | 否 | 读取指定路径笔记 |
| `web_search` | Backend | 读 | 否 | 可选联网搜索，默认关闭 |
| `propose_note_write` | Plugin | 写建议 | 是 | 生成新建、追加、修改建议 |
| `confirm_note_write` | Plugin UI | 写 | 是 | 用户确认后由插件调用 Vault API |

后端可调用 `propose_note_write`，但不能调用真正的写文件 API。真正写回只能由插件 UI 在用户确认后执行。

## 7. WebSocket 协议

协议尽量兼容 `nanobot` 的 WebSocket 事件风格，并扩展 KnoMate 专用事件。

### 7.1 基础事件

后端到插件：

- `ready`：连接建立。
- `message`：完整助手消息。
- `delta`：流式文本片段。
- `error`：错误。
- `task_status`：任务阶段状态。
- `tool_call`：请求插件执行工具。
- `write_preview`：请求展示写回预览。

插件到后端：

- `user_message`：用户输入。
- `tool_result`：插件工具执行结果。
- `write_decision`：用户接受或拒绝写回建议。
- `cancel_task`：取消当前任务。
- `heartbeat`：连接保活。

### 7.2 事件示例

```json
{
  "event": "tool_call",
  "taskId": "task_123",
  "callId": "call_456",
  "tool": "search_notes",
  "arguments": {
    "query": "柏拉图洞穴比喻",
    "topK": 8
  }
}
```

```json
{
  "event": "tool_result",
  "taskId": "task_123",
  "callId": "call_456",
  "ok": true,
  "result": {
    "matches": [
      {
        "path": "Philosophy/Allegory of the Cave.md",
        "title": "Allegory of the Cave",
        "snippet": "...",
        "score": 0.82
      }
    ]
  }
}
```

### 7.3 任务状态

MVP 只展示简洁阶段状态：

- `idle`
- `indexing`
- `searching_notes`
- `calling_model`
- `web_searching`
- `waiting_write_confirm`
- `writing_note`
- `completed`
- `failed`
- `cancelled`

不在普通 UI 中展示完整工具日志；后续可以增加调试模式。

## 8. 索引架构

索引由插件内 TypeScript 实现，归插件完全掌控。后端只通过工具协议请求检索结果。

### 8.1 存储位置

索引数据存储在 Obsidian 插件 data 目录，不污染 Vault：

```text
.obsidian/plugins/knomate/data/
  settings.json
  sessions/
  index/
    files.json
    keyword-index.json
    vector-index.bin 或 vector-index.json
    chunks.json
```

### 8.2 增量更新

插件监听 Vault 事件：

- `create`：新增索引。
- `modify`：重建该文件 chunks、关键词、向量。
- `delete`：移除索引。
- `rename`：更新路径并重建相关元数据。

同时提供命令：

- `KnoMate: Rebuild Index`
- `KnoMate: Pause Indexing`
- `KnoMate: Show Index Status`

### 8.3 关键词索引

参考 `obsidian-umbra` 的 keyword linker 思路：

- 从文件名、路径、H1、frontmatter title、tags、正文关键词构建索引。
- 忽略过短词、常见停用词、纯数字。
- 对 CamelCase、下划线、短横线做归一化。
- 检索时返回 path、title、snippet、score。

### 8.4 向量索引

第一版不在 TECH 中锁死具体 embedding 库，定义 `EmbeddingProvider` 接口和选型原则。

接口：

```ts
interface EmbeddingProvider {
  name: string;
  dimensions: number;
  embedTexts(texts: string[]): Promise<number[][]>;
}
```

选型原则：

- 不依赖 Python。
- 优先本地运行。
- CPU 可用。
- 模型体积和首次下载成本可接受。
- 支持增量 embedding。

候选方向：

- 纯 JS/Node 轻量 embedding 库。
- Transformers.js / ONNX 本地模型。
- 后续可选 Ollama embedding，但不作为 MVP 硬依赖。

### 8.5 文档切片

每个 Markdown 文件切成可检索片段：

- 优先按标题层级切分。
- 单片段过长时按段落切分。
- 保留 path、heading、line range、mtime、hash。
- 片段引用必须能回溯到原文件。

## 9. 写回架构

写回由插件独占执行。

写回类型：

- `create_note`
- `append_to_current_note`
- `update_note`

流程：

```mermaid
flowchart TD
    A["Agent 生成写回建议"] --> B["后端发送 write_preview"]
    B --> C["插件展示目标路径、操作类型、内容摘要"]
    C --> D{"是否修改已有笔记?"}
    D -->|是| E["展示 diff 预览"]
    D -->|否| F["展示内容摘要"]
    E --> G{"用户确认?"}
    F --> G
    G -->|拒绝| H["返回 write_decision rejected"]
    G -->|确认| I["插件使用 Vault API 写入"]
    I --> J["更新索引"]
    J --> K["返回写入结果"]
```

规则：

- 新建和追加显示内容摘要。
- 修改已有笔记必须显示 diff 预览。
- 用户确认前不得修改文件。
- MVP 不支持删除笔记。
- MVP 不支持自动移动文件。
- MVP 不支持后台定时写入。

## 10. 后端启动与生命周期

插件内置 backend 脚本，通过 Node child process 启动打包后的本地服务。

启动流程：

1. 插件加载设置。
2. 检查后端端口是否已有可用服务。
3. 若无服务，启动内置 backend。
4. 建立 WebSocket 连接。
5. 等待 `ready` 事件。
6. UI 显示连接状态。

异常处理：

- 后端启动失败：提示用户查看日志和端口配置。
- WebSocket 断开：插件尝试重连。
- 后端崩溃：插件可自动重启一次，之后提示用户手动处理。
- 插件卸载：关闭 WebSocket，并尝试停止子进程。

## 11. 配置与会话

配置存储在 Obsidian 插件 settings：

- 后端端口。
- Ollama base URL、模型名。
- OpenAI-compatible base URL、API key、模型名。
- 联网搜索开关和搜索 Provider 配置。
- 索引开关、topK、chunk 大小。
- 写回默认目录。

会话历史存储在插件 data：

```text
sessions/
  session_<id>.json
```

后端可维护运行时会话，但持久化以插件为准。插件重新连接后，可以把当前会话上下文重新发送给后端。

## 12. 安全边界

硬边界：

- 后端不得直接读写 Vault。
- 后端不得接收完整 Vault 索引快照。
- 后端只能通过工具协议请求插件执行 Vault 相关读操作。
- 写回必须由插件 UI 确认后执行。
- 删除笔记不进入 MVP。
- 联网搜索默认关闭。
- API key 不进入普通日志、聊天消息或模型上下文。

数据外发规则：

- 本地模型：可发送检索片段到本机模型服务。
- 云端模型：用户启用后，检索片段会发送到配置的云端兼容 API。
- 联网搜索：用户启用后，搜索 query 会发送到搜索服务。
- Vault 全量内容不得一次性发送给后端、模型或搜索服务。

## 13. 失败模式与缓解

| 失败 | 影响 | 缓解 |
|---|---|---|
| 后端启动失败 | Agent 不可用 | 插件显示连接失败、日志路径、重试按钮 |
| WebSocket 断开 | 当前任务中断 | 自动重连，任务标记为 failed 或 cancelled |
| 模型超时 | 无最终回答 | 超时状态、可重试、保留用户输入 |
| 工具参数非法 | 工具无法执行 | JSON Schema 校验并返回结构化错误 |
| 索引损坏 | 检索质量下降 | 提供重建索引命令 |
| 写入失败 | 结果未沉淀 | 显示目标路径和错误原因，不丢弃生成内容 |
| 云端模型泄露风险 | 笔记片段外发 | 设置页明确提示，默认本地优先 |
| 联网搜索误用 | query 外发 | 默认关闭，任务状态明确显示联网搜索中 |

## 14. 测试策略

MVP 必须覆盖：

- Plugin 单元测试：索引构建、事件处理、写回预览、设置读写。
- Backend 单元测试：AgentRunner 工具循环、Provider 适配、ToolRegistry 校验。
- Shared 协议测试：事件 schema、工具 schema、错误码。
- 集成测试：插件与后端 WebSocket 通信。
- Obsidian 手动验证：侧边栏聊天、索引状态、写回确认、diff。

重点测试用例：

- 后端请求 `search_notes`，插件返回 top-k 片段。
- 模型返回非法工具参数，后端拒绝执行。
- 用户拒绝写回，Vault 不变。
- 用户确认修改已有笔记，插件展示 diff 后写入。
- 联网搜索关闭时，后端不得调用搜索 Provider。

## 15. ADR

### ADR-001: 采用插件 + 本地 Node.js 后端架构

**状态**：Accepted

**背景**：KnoMate 需要 Obsidian UI、Vault API、Agent 工具循环和模型流式调用。完全放在插件内会让 UI 层承载过多 Agent 复杂度；完全放在后端又会扩大 Vault 权限风险。

**决策**：采用 Obsidian 插件 + 本地 Node.js 后端。插件自动启动后端，二者通过 WebSocket 通信。

**替代方案**：

- 全部放在插件内：部署简单，但 AgentRunner、Provider、工具循环、联网搜索会污染 UI 层。
- Python 后端：能直接复用 nanobot/Umbra，但违反“不依赖 Python/其他模块”的要求。
- 后端直接读写 Vault：实现简单，但安全边界差。

**后果**：

- 正面：职责清晰，后端可专注 Agent，插件掌控 Vault。
- 负面：需要维护进程生命周期和 WebSocket 协议。

### ADR-002: 不运行依赖 nanobot，使用 TypeScript/Node 重建其 Agent 分层逻辑

**状态**：Accepted

**背景**：用户要求项目完全自主，但也要求充分复用 nanobot 的 Agent 代码逻辑。

**决策**：不 import 或运行 `nanobot`，而是用 TypeScript/Node 重建其核心分层：AgentLoop、AgentRunner、Provider、ToolRegistry、Session。

**替代方案**：

- 直接运行 nanobot：复用度最高，但项目不自主。
- 只做简单模型代理：实现快，但不具备 Agent 工具循环。

**后果**：

- 正面：项目自主，架构仍吸收成熟 Agent Runtime 设计。
- 负面：需要重新实现和测试工具循环、Provider 差异、错误处理。

### ADR-003: WebSocket 协议兼容 nanobot 风格并扩展 KnoMate 事件

**状态**：Accepted

**背景**：Agent 需要流式输出、阶段状态、工具调用、写回确认。普通 HTTP 不够表达交互式任务过程。

**决策**：采用 WebSocket，保留 `ready/message/delta/error` 基础事件，并扩展 `task_status/tool_call/tool_result/write_preview/write_decision`。

**替代方案**：

- HTTP：简单但实时性弱。
- SSE：适合流式文本，但双向工具协议不如 WebSocket。

**后果**：

- 正面：支持流式输出和双向工具调用。
- 负面：协议需要版本管理和断线恢复策略。

### ADR-004: 索引由插件维护，后端通过工具协议请求检索

**状态**：Accepted

**背景**：索引依赖 Obsidian Vault 文件事件和路径语义。后端如果直接扫描 Vault，会扩大权限边界并产生状态竞争。

**决策**：插件维护关键词索引和向量索引；后端通过 `search_notes` 工具请求检索。

**替代方案**：

- 后端维护索引：Agent 调用简单，但需要后端读 Vault。
- 插件每次任务临时扫描：实现简单，但性能差。

**后果**：

- 正面：权限边界清晰，索引与 Obsidian 文件事件一致。
- 负面：插件需要承担 embedding、缓存和增量更新复杂度。

### ADR-005: 写回必须由插件确认并执行

**状态**：Accepted

**背景**：写回笔记是最高风险操作。PRD 明确要求写入和修改前确认，且 MVP 不支持删除笔记。

**决策**：后端只能生成写回建议；插件展示摘要或 diff；用户确认后插件用 Vault API 执行。

**替代方案**：

- 后端直接写 Vault：实现快，但绕过 Obsidian 状态管理。
- 插件自动写入：效率高，但风险不可接受。

**后果**：

- 正面：用户可控，降低误写风险。
- 负面：交互步骤增加。

## 16. 后续开放问题

- `EmbeddingProvider` 第一版具体选型。
- WebSearchProvider 第一版接入的搜索服务。
- backend 打包方式：随插件发布 JS bundle，还是发布独立可执行文件。
- 是否需要调试模式展示完整工具日志。
- 是否需要会话压缩和长期记忆机制。
- 是否需要任务取消后恢复部分结果。
