# KnoMate 技术设计

更新日期：2026-06-30

## 总体架构

```mermaid
C4Container
    title KnoMate MVP 容器图

    Person(user, "用户", "Obsidian 个人知识库使用者")
    System_Ext(ollama, "Ollama", "本地模型服务")
    System_Ext(openai, "OpenAI 兼容 API", "用户显式配置的模型接口")
    System_Ext(tavily, "Tavily", "用户显式启用的联网搜索")

    Container_Boundary(knomate, "KnoMate") {
        Container(plugin, "Obsidian 插件", "TypeScript / Obsidian API", "UI、设置、本地索引、Vault 工具、写回确认")
        Container(backend, "本地后端", "Node.js / TypeScript / ws", "Agent Runtime、Provider、工具循环、WebSocket 服务")
        Container(shared, "共享协议包", "TypeScript / Ajv", "事件、工具 schema、错误码、校验器")
    }

    ContainerDb(vault, "Obsidian Vault", "Markdown", "用户笔记")
    ContainerDb(memory, "进程内状态", "Map / Array", "会话、索引、待写回预览")

    Rel(user, plugin, "使用", "Obsidian UI")
    Rel(plugin, backend, "双向事件", "WebSocket")
    Rel(plugin, shared, "使用协议和 schema")
    Rel(backend, shared, "使用协议和 schema")
    Rel(plugin, vault, "读写", "Obsidian Vault API")
    Rel(plugin, memory, "维护索引和待确认写回")
    Rel(backend, ollama, "默认本地模型", "HTTP")
    Rel(backend, openai, "可选模型", "HTTPS")
    Rel(backend, tavily, "可选搜索", "HTTPS")
```

核心边界：

- 后端不直接读取、扫描、创建、修改、删除 Vault。
- Vault 访问只发生在插件侧，通过 Obsidian API。
- 写回必须先生成预览，再由用户接受后执行。
- 联网搜索默认禁用，未显式配置时返回结构化错误。
- 生产源码不包含 mock、fake、stub 或测试型运行实现。

## 模块职责

```mermaid
flowchart TB
    subgraph plugin[plugin]
        Main[main.ts\n生命周期注册]
        Runtime[KnoMateRuntime
BackendProcessManager\n索引/工具/client 组装]
        View[KnoMateView\n侧边栏 UI]
        Settings[KnoMateSettingTab\n真实设置页]
        Index[KeywordIndex
VectorIndex
OllamaEmbeddingProvider\nMarkdownParser\nsearchCombinedIndex]
        Tools[PluginToolExecutor]
        Writer[VaultWriter\n确认后写入]
        Client[KnoMateClient\nWebSocket 客户端]
    end

    subgraph backend[backend]
        WSS[websocketServer]
        Loop[AgentLoop]
        Runner[AgentRunner]
        Registry[ToolRegistry]
        Bridge[PluginToolBridge]
        Providers[Ollama/OpenAI-compatible
流式 onDelta]
        WebSearch[WebSearchProvider]
    end

    subgraph shared[shared]
        Events[事件类型]
        Schemas[工具 JSON Schema]
        Validators[Ajv 校验]
        Errors[错误码]
    end

    Main --> Runtime
    Main --> View
    Main --> Settings
    Runtime --> Index
    Runtime --> Tools
    Runtime --> Writer
    Runtime --> Client
    Client <--> WSS
    WSS --> Loop
    Loop --> Runner
    Runner --> Registry
    Registry --> Bridge
    Registry --> WebSearch
    Runner --> Providers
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
    Client->>Server: user_message
    Server->>Loop: runUserMessage
    Loop->>View: task_status calling_model
    Loop->>Runner: run
    Runner->>Provider: chat(messages, tools)
    alt 模型请求插件工具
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
    Client-->>View: 订阅通知并重绘
```

AgentRunner 规则：

- 最大工具循环：`8`。
- 空 final content 视为模型失败。
- 空 tool_calls 数组视为模型失败。
- 多个工具调用并发执行。
- 工具参数先经共享 JSON Schema 校验。

## WebSocket 协议

```mermaid
stateDiagram-v2
    [*] --> disconnected
    disconnected --> connecting: client.connect
    connecting --> connected: ready/open
    connecting --> disconnected: error/close
    connected --> calling_model: user_message
    calling_model --> waiting_tool: tool_call
    waiting_tool --> calling_model: tool_result
    calling_model --> waiting_write_confirm: write_preview
    waiting_write_confirm --> writing_note: accept
    waiting_write_confirm --> cancelled: reject
    writing_note --> completed: Vault 写入成功
    calling_model --> completed: message
    calling_model --> failed: error
    connected --> disconnected: close
```

事件由 `shared/src/protocol/events.ts` 定义，由 `validateEventEnvelope()` 做最小结构校验。工具参数由 `shared/src/schemas/toolSchemas.ts` 定义并通过 Ajv 校验。

## 索引设计

```mermaid
flowchart LR
    Vault[Markdown 文件] --> Parser[MarkdownParser]
    Parser --> Chunks[标题片段]
    Chunks --> Keyword[KeywordIndex]
    Query[用户查询] --> Combined[searchCombinedIndex]
    Keyword --> Combined
    Vector[VectorIndex] --> Combined
    Combined --> Results[按 path/heading 去重排序]
```

当前运行时（已全部接入）：

- `KnoMateRuntime.rebuildIndex()` 扫描真实 Markdown 文件。
- `MarkdownParser` 解析 frontmatter、标题、标签、片段。
- `KeywordIndex` 建立内存倒排索引，支持中英文 token。
- `searchCombinedIndex` 支持关键词和向量结果合并
- `VectorIndex` + `OllamaEmbeddingProvider` 已在配置 embedding 模型后自动接入运行时；关键词与向量索引同步重建、并行检索。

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
    Writer -->|失败| Error[记录结构化错误]
    Notify --> Done[UI 状态 completed]
```

写回支持：

- `create_note`：目标存在时拒绝覆盖；自动创建父目录。
- `append_to_current_note`：读取原文后追加。
- `update_note`：整体替换目标笔记，预览阶段生成行级 diff。

安全约束：

- 拒绝不修改 Vault。
- 后端只能提出写回建议，不能执行 Vault 写入。
- 插件确认后才调用 `VaultWriter`。

## Provider 与联网搜索

```mermaid
flowchart LR
    Env[环境变量] --> Factory[providerFactory]
    Factory -->|默认| Ollama[OllamaProvider]
    Factory -->|KNOMATE_PROVIDER=openai-compatible| OpenAI[OpenAICompatibleProvider]
    Backend --> Web{WEB_SEARCH_ENABLED}
    Web -->|false| Disabled[DisabledWebSearchProvider]
    Web -->|true + tavily| Tavily[TavilyWebSearchProvider]
```

模型配置：

- 默认 Provider：Ollama。
- `OLLAMA_MODEL` 必填。
- OpenAI 兼容模式需要 `OPENAI_COMPATIBLE_BASE_URL`、`OPENAI_COMPATIBLE_API_KEY`、`OPENAI_COMPATIBLE_MODEL`。
- API key 不写入日志、聊天消息或测试快照。

联网搜索：

- 默认禁用。
- 禁用时返回 `WEB_SEARCH_DISABLED`。
- Tavily 请求失败返回 `WEB_SEARCH_REQUEST_FAILED`，错误信息脱敏。

## 构建与验证

```mermaid
flowchart LR
    Install[npm install] --> Test[npm test]
    Test --> Type[npm run typecheck]
    Type --> Build[npm run build]
    Build --> Manual[Obsidian 手工验收]
```

统一命令：

```bash
npm test
npm run typecheck
npm run build
```

当前架构不做旧版本兼容层，以清晰边界和可验证 MVP 为优先。
