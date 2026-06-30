# KnoMate 业务流程与数据流

更新日期：2026-06-30

## 1. 聊天主流程

```mermaid
sequenceDiagram
    autonumber
    actor User as 用户
    participant View as KnoMateView
    participant VM as ViewModel
    participant Client as KnoMateClient
    participant Backend as WebSocketServer
    participant Agent as AgentLoop/Runner
    participant Provider as 模型 Provider

    User->>View: 输入任务并发送
    View->>VM: submitMessage
    VM->>Client: sendUserMessage
    Client->>Backend: user_message
    Backend->>Agent: runUserMessage
    Agent-->>Backend: task_status calling_model
    Backend-->>Client: task_status
    Client-->>View: 订阅通知重绘
    Agent->>Provider: chat
    Provider-->>Agent: final 或 tool_calls
    Agent-->>Backend: message
    Backend-->>Client: message
    Client-->>View: 更新聊天消息
```

数据流：

1. 用户输入只进入 `user_message.content`。
2. 插件本地先把用户消息加入 UI 状态。
3. 后端按连接串行处理 `user_message`。
4. 后端回复通过 client state 进入侧边栏，视图通过订阅自动重绘。
5. 模型错误、协议错误和连接错误统一进入 `chat.lastError`。

## 2. 插件工具调用流程

```mermaid
sequenceDiagram
    autonumber
    participant Runner as AgentRunner
    participant Registry as ToolRegistry
    participant Bridge as PluginToolBridge
    participant WS as WebSocketServer
    participant Client as KnoMateClient
    participant Tools as PluginToolExecutor

    Runner->>Registry: execute tool_call
    Registry->>Registry: JSON Schema 校验
    Registry->>Bridge: requestPluginTool
    Bridge->>WS: tool_call
    WS->>Client: tool_call
    Client->>Tools: execute
    Tools-->>Client: tool_result
    Client->>WS: tool_result
    WS->>Bridge: resolveToolResult
    Bridge-->>Registry: ToolResultEnvelope
    Registry-->>Runner: 工具结果
```

数据流：

- `ToolRegistry` 不知道 Obsidian API，只知道工具 schema 和 scope。
- 插件作用域工具必须经过 WebSocket 往返。
- `tool_result` 不排队等待当前用户任务完成，避免工具结果被自身阻塞。
- WebSocket 关闭时，所有 pending 工具调用返回 `WEBSOCKET_DISCONNECTED`。

## 3. 本地笔记搜索流程

```mermaid
flowchart TD
    A[用户触发重建索引] --> B[app.vault.getMarkdownFiles]
    B --> C[读取 Markdown]
    C --> D[MarkdownParser]
    D --> E[按标题生成 chunks]
    E --> F[KeywordIndex.addChunks]
    F --> G[索引状态 files/chunks/lastBuiltAt]

    Q[Agent 调用 search_notes] --> V[validateToolArguments]
    V --> S[PluginToolExecutor.searchNotes]
    S --> K[KeywordIndex.search]
    K --> R[searchCombinedIndex]
    R --> O[返回 matches]
```

详细数据：

| 阶段 | 输入 | 输出 | 说明 |
|---|---|---|---|
| 解析 | `path`、Markdown 原文 | `title`、`tags`、`headings`、`chunks` | frontmatter 和标题优先 |
| 建索引 | `MarkdownChunk[]` | 倒排索引 | token 包含路径、标题、标题层级、标签、正文 |
| 查询 | `query`、`topK` | `KeywordSearchResult[]` | 关键词与向量并行检索后合并去重 |
| 合并 | keyword/vector 结果 | `CombinedSearchResult[]` | VectorIndex + OllamaEmbeddingProvider 已接入 |

## 4. 知识补全流程

```mermaid
flowchart LR
    User[用户请求补全] --> Current[read_current_note]
    Current --> Search[search_notes]
    Search --> Context[组装本地上下文]
    Context --> Model[模型生成]
    Model --> Answer[带来源回答]
    Model --> Proposal[可选写回建议]
    Proposal --> Preview[write_preview]
```

数据流：

1. Agent 可读取当前打开 Markdown 笔记。
2. Agent 可按主题搜索本地索引片段。
3. 本地来源进入模型上下文时以路径、标题、片段形式传递，不发送全量 Vault。
4. 回答应保留本地来源路径或标题。
5. 如需要沉淀结果，Agent 调用 `propose_note_write` 生成预览。

## 5. 写回确认流程

```mermaid
sequenceDiagram
    autonumber
    participant Agent as AgentRunner
    participant Plugin as PluginToolExecutor
    participant Client as KnoMateClient
    participant UI as KnoMateView
    participant Writer as VaultWriter
    participant Vault as Obsidian Vault
    participant Backend as WebSocketServer

    Agent->>Plugin: propose_note_write
    Plugin-->>Agent: preview
    Agent-->>Backend: write_preview
    Backend-->>Client: write_preview
    Client-->>UI: pendingWritePreview
    UI->>Client: acceptWritePreview
    Client->>Writer: write accepted
    Writer->>Vault: create/modify
    Vault-->>Writer: ok
    Client->>Backend: write_decision accepted=true
    Client-->>UI: status completed
```

拒绝分支：

```mermaid
flowchart LR
    Preview[写回预览] --> Reject[用户拒绝]
    Reject --> Client[清空 pendingWritePreview]
    Client --> Backend[write_decision accepted=false]
    Client --> UI[状态 cancelled]
    Reject --> Vault[Vault 不变]
```

写回数据：

| 操作 | 输入 | Vault 行为 |
|---|---|---|
| `create_note` | `targetPath`、`content` | 创建父目录后新建；目标存在则拒绝覆盖 |
| `append_to_current_note` | `targetPath`、`content` | 读取原文并追加 |
| `update_note` | `targetPath`、`content` | 替换目标文件；预览展示行级 diff |

## 6. 联网搜索流程

```mermaid
flowchart TD
    A[Agent 调用 web_search] --> B[ToolRegistry 校验参数]
    B --> C{WEB_SEARCH_ENABLED}
    C -->|false| D[DisabledWebSearchProvider]
    D --> E[返回 WEB_SEARCH_DISABLED]
    C -->|true| F{WEB_SEARCH_PROVIDER=tavily}
    F -->|是| G[TavilyWebSearchProvider]
    G --> H[POST Tavily API]
    H --> I[返回 title/url/snippet]
    F -->|否| E
```

数据流：

- 搜索 query 只在用户显式启用联网搜索后外发。
- Tavily API key 只进入请求头，不写入错误明文。
- 网络结果写入最终内容时必须保留 URL。

## 7. 后端连接流程

```mermaid
stateDiagram-v2
    [*] --> plugin_loaded
    plugin_loaded --> runtime_created
    runtime_created --> connecting: client.connect(ws://host:port)
    connecting --> connected: WebSocket open 或 ready
    connecting --> disconnected: error/close
    connected --> disconnected: close
    disconnected --> connecting: 设置保存后重建 runtime
```

数据流：

1. 插件读取保存设置并合并默认值。
2. `createBackendWebSocketUrl(settings.backend)` 生成连接地址。
3. `KnoMateClient.connect()` 建立 WebSocket。
4. 连接状态写入 client state。
5. 视图订阅 client state 并重绘。

说明：当前插件会连接配置的本地后端；已通过 `BackendProcessManager` + `child_process.spawn` 自动拉起后端，健康检查和确定性停止已接入。

## 8. 设置保存流程

```mermaid
flowchart TD
    A[用户修改设置] --> B[KnoMateSettingTab]
    B --> C[更新 plugin.settings]
    C --> D[plugin.saveData]
    D --> E[关闭旧 runtime]
    E --> F[按新设置创建 runtime]
    F --> G[重新连接后端]
```

设置数据：

- 后端：`host`、`port`、`logPath`。
- 模型：Ollama、OpenAI 兼容配置。
- 联网搜索：开关、provider、API key。
- 索引：开关、topK、chunkSize。
- 写回：默认目录。

API key 字段使用 password 输入；日志安全副本由 `redactSettingsForLog()` 生成。

## 9. 失败处理流程

```mermaid
flowchart TD
    Failure{失败来源} --> JSON[非法 JSON]
    Failure --> Event[非法事件]
    Failure --> Model[模型失败]
    Failure --> Tool[工具失败]
    Failure --> Write[写回失败]
    Failure --> WS[连接断开]

    JSON --> Error[结构化错误]
    Event --> Error
    Model --> Error
    Tool --> ToolResult[tool_result ok=false]
    Write --> UIError[chat.lastError]
    WS --> Pending[销毁 pending 工具调用]
```

规则：

- 所有跨包错误使用 `KnoMateError`。
- 工具失败不会直接抛到 WebSocket 之外，而是形成 `ToolResultEnvelope`。
- 用户拒绝写回属于可预期业务分支，不修改 Vault。
- 写回失败不发送 accepted=true 的 `write_decision`。
