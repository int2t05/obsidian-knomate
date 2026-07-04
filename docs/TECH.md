# KnoMate 技术设计

## 总体架构

```mermaid
C4Container
    title KnoMate 容器图

    Person(user, "用户", "Obsidian 使用者")
    System_Ext(ollama, "Ollama", "本地模型服务")
    System_Ext(openai, "OpenAI 兼容 API", "用户配置的模型接口")
    System_Ext(tavily, "Tavily", "可选联网搜索")

    Container_Boundary(knomate, "KnoMate") {
        Container(plugin, "Obsidian 插件", "TypeScript / Obsidian API", "UI、设置、索引、Vault 工具、写回确认")
        Container(backend, "本地后端", "Node.js / TypeScript / ws", "Agent Runtime、Provider、工具循环、WebSocket 服务")
        Container(shared, "共享协议包", "TypeScript / Ajv", "事件类型、工具 schema、错误码、常量")
    }

    ContainerDb(vault, "Obsidian Vault", "Markdown", "用户笔记")
    ContainerDb(memory, "进程内状态", "Map / Array", "会话、索引、写回预览")

    Rel(user, plugin, "使用", "Obsidian UI")
    Rel(plugin, backend, "双向事件", "WebSocket")
    Rel(plugin, shared, "协议和 schema")
    Rel(backend, shared, "协议和 schema")
    Rel(plugin, vault, "读写", "Obsidian Vault API")
    Rel(plugin, memory, "索引和写回预览")
    Rel(backend, ollama, "默认本地模型", "HTTP")
    Rel(backend, openai, "可选模型", "HTTPS")
    Rel(backend, tavily, "可选搜索", "HTTPS")
```

**核心边界：**

- 后端不直接访问 Vault。所有 Vault 读写由插件通过 Obsidian API 执行。
- 写回先生成预览，用户确认后写入。
- 联网搜索默认禁用，未配置时返回 `WEB_SEARCH_DISABLED`。
- API key 不进入日志、聊天、错误信息或测试快照。
- 生产源码不含 mock、fake、stub。

## 模块职责

```mermaid
flowchart TB
    subgraph plugin[plugin]
        Main[main.ts<br/>生命周期注册]
        Runtime[KnoMateRuntime<br/>进程管理/索引/client 组装]
        View[KnoMateView<br/>侧边栏 UI]
        Settings[KnoMateSettingTab<br/>设置页]
        Index[KeywordIndex<br/>VectorIndex<br/>EmbeddingProvider<br/>MarkdownParser<br/>IndexOrchestrator]
        Tools[PluginToolExecutor]
        Writer[VaultWriter<br/>确认后写入]
        Client[KnoMateClient<br/>WebSocket 客户端]
        Session[SessionManager<br/>多会话持久化]
    end

    subgraph backend[backend]
        WSS[websocketServer<br/>HTTP /health]
        Handlers[messageHandlers<br/>事件路由]
        Loop[AgentLoop<br/>系统提示词注入]
        Runner[AgentRunner<br/>工具循环 max 8]
        Registry[ToolRegistry<br/>JSON Schema 校验]
        Bridge[PluginToolBridge<br/>插件工具桥接]
        Providers[Ollama/OpenAI Provider<br/>流式 onDelta]
        WebSearch[WebSearchProvider]
    end

    subgraph shared[shared]
        Events[事件类型]
        Schemas[工具 JSON Schema]
        Validators[Ajv 校验]
        Errors[20 种错误码]
    end

    Main --> Runtime
    Main --> View
    Main --> Settings
    Runtime --> Index
    Runtime --> Tools
    Runtime --> Writer
    Runtime --> Client
    Runtime --> Session
    Client <--> WSS
    WSS --> Handlers
    Handlers --> Loop
    Loop --> Runner
    Runner --> Registry
    Runner --> Providers
    Registry --> Bridge
    Registry --> WebSearch
    plugin --> shared
    backend --> shared
```

## Agent Runtime

```mermaid
sequenceDiagram
    autonumber
    actor User as 用户
    participant View as KnoMateView
    participant Client as KnoMateClient
    participant Server as WebSocketServer
    participant Loop as AgentLoop
    participant Runner as AgentRunner
    participant Provider as Provider
    participant Registry as ToolRegistry
    participant Plugin as PluginToolExecutor

    User->>View: 输入任务
    View->>Client: sendUserMessage
    Client->>Server: user_message(含历史消息)
    Server->>Loop: runUserMessage
    Loop->>Loop: 注入系统提示词
    Loop->>View: task_status calling_model
    Loop->>Runner: run(messages, tools)
    Runner->>Provider: chat
    alt 模型请求工具
        Provider-->>Runner: tool_calls
        Runner->>Registry: execute
        Registry->>Server: tool_call
        Server->>Client: tool_call
        Client->>Plugin: execute
        Plugin-->>Client: tool_result
        Client->>Server: tool_result
        Server->>Registry: resolve
        Runner->>Provider: 带 tool_result 继续
    else 模型直接回答
        Provider-->>Runner: final
    end
    Runner-->>Loop: result
    Loop-->>Server: message / write_preview
    Server-->>Client: 后端事件
    Client-->>View: 通知重绘
```

**AgentRunner 规则：**

- 最大工具循环次数：8。
- 空 final content 视为模型失败。
- 空 tool_calls 数组视为模型失败。
- 多个工具调用并发执行。
- 工具参数经 Ajv JSON Schema 校验。
- Assistant tool_calls 消息写入历史，tool 结果以 `role: "tool"` 回传。

**系统提示词：** 硬编码于 `AgentLoop`，定义角色、能力列表和四条行为准则：优先 search_notes、标注来源、写回前预览、简洁 Markdown 回答。

## WebSocket 协议

```mermaid
stateDiagram-v2
    [*] --> disconnected
    disconnected --> connecting: client.connect
    connecting --> connected: ready / open
    connecting --> disconnected: error / close
    connected --> calling_model: user_message
    calling_model --> searching_notes: tool_call(search_notes)
    searching_notes --> calling_model: tool_result
    calling_model --> web_searching: tool_call(web_search)
    web_searching --> calling_model: tool_result
    calling_model --> waiting_write_confirm: write_preview
    waiting_write_confirm --> writing_note: accept
    waiting_write_confirm --> cancelled: reject
    writing_note --> completed: 写入成功
    calling_model --> completed: message
    calling_model --> failed: error
    connected --> disconnected: close
```

事件由 `shared/src/protocol/events.ts` 定义，`validateEventEnvelope()` 做结构校验。工具参数由 `shared/src/schemas/toolSchemas.ts` 定义（Ajv）。

## 索引设计

```mermaid
flowchart LR
    Vault[Markdown 文件] --> Parser[MarkdownParser]
    Parser --> Chunks[标题片段]
    Chunks --> Keyword[KeywordIndex<br/>CJK bigram + IDF]
    Chunks --> Vector[VectorIndex<br/>cosine similarity]
    Query[用户查询] --> Combined[searchCombinedIndex]
    Keyword --> Combined
    Vector --> Combined
    Combined --> Results[按路径/标题去重排序]
```

- **KeywordIndex** — 倒排索引，中英文 token 化，停用词过滤，IDF 加权。
- **VectorIndex** — 语义向量索引，EmbeddingProvider 接口支持 Ollama 和 OpenAI，cosine 相似度。
- **IndexOrchestrator** — 编排重建和增量更新，指纹比对（文件路径+mtime 哈希）跳过全量重建。
- **CombinedSearch** — 关键词与向量并行检索，按 `path/heading` 去重合并排序。

## 写回设计

```mermaid
flowchart TD
    Tool[propose_note_write] --> Preview[createWritePreview]
    Preview --> Client[pendingWritePreview]
    Client --> UI[侧边栏确认 UI]
    UI --> Decision{用户选择}
    Decision -->|拒绝| Reject[sendWriteDecision accepted=false]
    Decision -->|接受| Writer[VaultWriter.write]
    Writer -->|成功| Notify[sendWriteDecision accepted=true]
    Writer -->|失败| Error[记录错误]
    Notify --> Done[状态 completed]
```

- `create_note` — 目标存在时拒绝覆盖，自动创建父目录。
- `append_to_current_note` — 读取原文后追加。
- `update_note` — 整体替换，预览阶段生成行级 diff。
- 后端只能建议写回，不能执行 Vault 写入。

## Provider 与联网搜索

```mermaid
flowchart LR
    Settings[用户设置] -->|llmProvider| LLM{聊天 Provider}
    Settings -->|embeddingProvider| EMB{向量 Provider}
    LLM -->|ollama| OllamaLLM[OllamaProvider]
    LLM -->|openai| OpenAILLM[OpenAICompatibleProvider]
    EMB -->|ollama| OllamaEmb[OllamaEmbeddingProvider]
    EMB -->|openai| OpenAIEmb[OpenAIEmbeddingProvider]
    Backend --> Web{WEB_SEARCH_ENABLED}
    Web -->|false| Disabled[返回 WEB_SEARCH_DISABLED]
    Web -->|true| Tavily[TavilyWebSearchProvider]
```

聊天和 Embedding Provider 独立可选。流式输出双格式兼容（SSE + NDJSON）。联网搜索默认关闭，仅 Tavily 一种后端。

## 构建

```mermaid
flowchart LR
    Install[npm install] --> Test[npm test]
    Test --> Type[npm run typecheck]
    Type --> Build[npm run build]
```

- plugin 用 esbuild 构建。
- backend 用 tsup 构建，输出自包含 bundle。
- shared 作为 npm workspace 被两者引用。
