# KnoMate 业务流程与数据流

## 1. 聊天主流程

```mermaid
sequenceDiagram
    autonumber
    actor User as 用户
    participant View as KnoMateView
    participant Client as KnoMateClient
    participant Backend as WebSocketServer
    participant Agent as AgentLoop/Runner
    participant Provider as 模型 Provider

    User->>View: 输入任务并发送
    View->>Client: sendUserMessage(含历史)
    Client->>Client: 乐观更新 UI
    Client->>Backend: user_message {content, messages[]}
    Backend->>Agent: runUserMessage
    Agent->>Agent: 注入系统提示词
    Agent-->>Backend: task_status calling_model
    Backend-->>Client: task_status
    Client-->>View: 订阅重绘
    Agent->>Provider: chat(messages, tools)
    Provider-->>Agent: delta 流式推送
    Agent-->>Backend: delta
    Backend-->>Client: delta
    Client-->>View: 流式更新
    Provider-->>Agent: final 或 tool_calls
    Agent-->>Backend: message
    Backend-->>Client: message
    Client-->>View: 最终回答
```

**数据流：**

1. 用户输入进入 `user_message.content`，历史消息进入 `user_message.messages`。
2. 插件先乐观更新 UI（写入用户消息），再通过 WebSocket 发送。
3. 后端按连接串行处理 `user_message`；历史消息仅传 user/assistant 角色。
4. AgentLoop 检查历史是否含 system 消息，不含则注入系统提示词。
5. 流式输出通过 `delta` 事件逐 chunk 推送至 UI。
6. 协议错误和模型错误统一进入 `chat.lastError`。

## 2. 工具调用流程

```mermaid
sequenceDiagram
    autonumber
    participant Runner as AgentRunner
    participant Registry as ToolRegistry
    participant Bridge as PluginToolBridge
    participant WS as WebSocketServer
    participant Client as KnoMateClient
    participant Tools as PluginToolExecutor

    Runner->>Registry: execute
    Registry->>Registry: JSON Schema 校验
    alt 插件作用域工具
        Registry->>Bridge: requestPluginTool
        Bridge->>WS: tool_call
        WS->>Client: tool_call
        Client->>Tools: execute
        Tools-->>Client: tool_result
        Client->>WS: tool_result
        WS->>Bridge: resolve
        Bridge-->>Registry: ToolResultEnvelope
    else 后端作用域工具
        Registry->>Registry: 本地执行
    end
    Registry-->>Runner: 结果
    Runner->>Runner: 写入历史 {role:"assistant", tool_calls:[...]}
    Runner->>Runner: 写入历史 {role:"tool", tool_call_id, content}
```

**数据流：**

- ToolRegistry 不知 Obsidian API，只知工具 schema 和 scope。
- 插件工具必须经过 WebSocket 往返；后端工具（web_search）本地执行。
- `tool_result` 不排队等待用户任务完成，避免工具结果被自身阻塞。
- WebSocket 关闭时所有 pending 工具调用返回 `WEBSOCKET_DISCONNECTED`。
- 工具执行结果以 `{role: "tool", tool_call_id, content}` 写入聊天历史。

## 3. 索引检索流程

```mermaid
flowchart TD
    A[用户触发重建索引] --> B[app.vault.getMarkdownFiles]
    B --> C[读取 Markdown]
    C --> D[MarkdownParser]
    D --> E[按标题生成 chunks]
    E --> F1[KeywordIndex.addChunks]
    E --> F2[VectorIndex.addChunks]
    F1 --> G[索引状态 files/chunks/lastBuiltAt]
    F2 --> G

    Q[Agent 调用 search_notes] --> V[validateToolArguments]
    V --> S[PluginToolExecutor.searchNotes]
    S --> K[searchCombinedIndex]
    K --> K1[KeywordIndex.search]
    K --> K2[VectorIndex.search]
    K1 --> R[合并去重排序]
    K2 --> R
    R --> O[返回 matches]
```

**阶段数据：**

| 阶段 | 输入 | 输出 | 说明 |
|---|---|---|---|
| 解析 | 文件路径、Markdown 原文 | title、tags、headings、chunks | frontmatter 和标题优先 |
| 关键词索引 | MarkdownChunk[] | 倒排索引 | CJK bigram token、IDF 加权、停用词过滤 |
| 向量索引 | MarkdownChunk[] | 向量存储 | EmbeddingProvider 接口，cosine 相似度 |
| 查询 | query、topK | CombinedSearchResult[] | 关键词+向量并行，按 path/heading 去重 |
| 快照 | 全部 md 路径+mtime | 指纹哈希 | 保存至 plugin data，重启比对跳过全量 |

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

**数据流：**

1. Agent 读取当前打开笔记作为上下文起点。
2. Agent 按主题搜索本地索引片段。
3. 本地来源以路径、标题、片段形式传入模型上下文，不发送全量 Vault。
4. 回答保留来源路径或标题；网络结果保留 URL。
5. 如需沉淀，Agent 调用 `propose_note_write` 生成预览。

## 5. 写回确认流程

```mermaid
sequenceDiagram
    autonumber
    participant Agent as AgentLoop/Runner
    participant Plugin as PluginToolExecutor
    participant Client as KnoMateClient
    participant Writer as VaultWriter
    participant Vault as Obsidian Vault
    participant Backend as WebSocketServer

    Agent->>Plugin: propose_note_write
    Plugin-->>Agent: preview
    Agent-->>Backend: write_preview
    Backend-->>Client: write_preview
    Client->>Client: pendingWritePreview
    Client-->>UI: 展示预览
    UI->>Client: acceptWritePreview / rejectWritePreview
    alt 接受
        Client->>Writer: write
        Writer->>Vault: create/modify
        Vault-->>Writer: ok
        Client->>Backend: write_decision accepted=true
        Client-->>UI: status completed
    else 拒绝
        Client->>Backend: write_decision accepted=false
        Client-->>UI: status cancelled
    end
```

**操作行为：**

| 操作 | 输入 | Vault 行为 |
|---|---|---|
| `create_note` | targetPath、content | 创建父目录后新建；目标存在则拒绝覆盖 |
| `append_to_current_note` | targetPath、content | 读取原文后追加到末尾 |
| `update_note` | targetPath、content、previousContent | 替换目标文件；预览展示行级 diff |

**安全约束：** 拒绝不修改 Vault。后端只能建议写回，插件确认后调用 `VaultWriter`。写回失败不发送 `accepted=true`。

## 6. 联网搜索流程

```mermaid
flowchart TD
    A[Agent 调用 web_search] --> B[ToolRegistry 校验参数]
    B --> C{WEB_SEARCH_ENABLED}
    C -->|false| D[返回 WEB_SEARCH_DISABLED]
    C -->|true + tavily| G[TavilyWebSearchProvider]
    G --> H[POST Tavily API]
    H --> I[返回 title/url/snippet]
```

**数据流：** 搜索 query 仅在用户显式启用后外发。Tavily API key 仅进请求头，不写入错误明文。网络结果写入最终内容时须保留 URL。

## 7. 后端连接流程

```mermaid
stateDiagram-v2
    [*] --> plugin_loaded
    plugin_loaded --> runtime_created: 读取设置
    runtime_created --> backend_starting: spawn 后端进程
    backend_starting --> health_polling: 轮询 /health
    health_polling --> connecting: 健康检查通过
    connecting --> connected: WebSocket open / ready
    connecting --> disconnected: error / close
    connected --> disconnected: close / 进程退出
    disconnected --> connecting: 设置保存后重建
```

**数据流：**

1. 插件读取保存设置并合并默认值。
2. `BackendProcessManager.spawn()` 启动后端子进程。
3. `waitForBackendHealth()` 轮询 HTTP `/health` 端点。
4. 健康检查通过后 `KnoMateClient.connect()` 建立 WebSocket。
5. 卸载时 `SIGTERM` → 等待 5s → `SIGKILL` 两级停止。

## 8. 设置保存流程

```mermaid
flowchart TD
    A[用户修改设置] --> B[KnoMateSettingTab]
    B --> C[更新 plugin.settings]
    C --> D[plugin.saveData]
    D --> E[关闭旧 runtime]
    E --> F[按新设置创建 runtime]
    F --> G[spawn 后端 + 健康检查]
    G --> H[重新连接 WebSocket]
```

**设置结构：**

- `backend` — host、port、entryPath。
- `llmProvider` / `embeddingProvider` — 各独立选择 ollama 或 openai。
- `ollama` — baseUrl、model、embeddingBaseUrl、embeddingModel、embeddingDimensions。
- `openAICompatible` — baseUrl、apiKey、model、embeddingBaseUrl、embeddingApiKey、embeddingModel、embeddingDimensions。
- `webSearch` — enabled、provider、apiKey。
- `indexing` — enabled、topK、chunkSize、contextTurns。
- `writeBack` — defaultDirectory。

API key 字段用 password 输入；日志由 `redactSettingsForLog()` 脱敏。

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

**规则：**

- 所有跨包错误使用 `KnoMateError`（code + message + details）。
- 工具失败不抛出异常，形成 `ToolResultEnvelope { ok: false, error }`。
- 用户拒绝写回为正常业务分支，不修改 Vault。
- 写回失败不发送 `accepted=true` 的 `write_decision`。
