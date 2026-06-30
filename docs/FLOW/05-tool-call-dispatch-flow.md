# 工具调用分发流程

## Mermaid 图

```mermaid
flowchart TD
    subgraph Registration["工具注册"]
        BuiltIn["getBuiltInToolDefinitions()"] -->|5个MVP工具| TR["createToolRegistry(pluginBridge?)"]
        TR -->|tools.set| ToolMap["Map&lt;ToolName, ToolDefinition&gt;"]
        TR -->|new Map| HandlerMap["Map&lt;ToolName, BackendToolHandler&gt;"]
        Runtime["createBackendRuntime(options)"] --> TR
        Runtime -->|registerBackendHandler| HandlerMap
    end

    subgraph Dispatch["工具调用分发"]
        Runner["AgentRunner.run()"] -->|tool_calls| Execute["ToolRegistry.execute(call)"]
        
        Execute --> Check1{"tools.get(tool)?"}
        Check1 -->|未注册| Err1["UNKNOWN_TOOL"]
        Check1 -->|已注册| Check2{"validateToolArguments(tool, args)?"}
        Check2 -->|非法| Err2["INVALID_TOOL_ARGUMENTS"]
        Check2 -->|合法| Check3{"tool.scope?"}
        
        Check3 -->|"plugin"| Bridge["pluginToolBridge<br/>requestPluginTool"]
        Check3 -->|"backend"| Handler["backendHandlers.get(tool)<br/>handler(args, call)"]
    end

    subgraph PluginExec["插件端执行 (4个工具)"]
        Bridge -->|WebSocket tool_call| Executor["PluginToolExecutor.execute"]
        Executor -->|read_current_note| RCN["adapter.getCurrentNotePath<br/>+ readNoteByPath"]
        Executor -->|search_notes| SN["adapter.searchNotes<br/>→ searchCombinedIndex"]
        Executor -->|get_note_by_path| GNP["adapter.readNoteByPath"]
        Executor -->|propose_note_write| PNW["createWritePreview<br/>→ 预览生成"]
    end

    subgraph BackendExec["后端执行 (1个工具)"]
        Handler -->|web_search| WS["WebSearchProvider.search"]
    end

    RCN --> Result["tool_result"]
    SN --> Result
    GNP --> Result
    PNW --> Result
    WS --> Result
    
    Result --> Backfill["messages.push({role:'tool', content})"]
    Backfill --> Runner
```

## 图说明

该图从上到下分为四个子图，完整展示了 Agent 工具调用从注册到执行再到结果回填的全链路。

### 工具注册区（顶部）
展示系统启动时的**一次性初始化**流程：
- **getBuiltInToolDefinitions()** 节点产出 5 个 MVP 工具定义（包含 name、description、JSON Schema、scope、readOnly、requiresConfirmation）
- `createToolRegistry(pluginBridge?)` 收到工具定义后双路存储：
  - 右路：`tools.set()` 将所有工具的 `ToolDefinition` 存入 `Map<ToolName, ToolDefinition>`
  - 左路：`new Map()` 初始化空的 `Map<ToolName, BackendToolHandler>`，等待运行时绑定
- `createBackendRuntime(options)` 是运行时组装入口：它创建 ToolRegistry 并调用 `registerBackendHandler("web_search", handler)` 将后端工具处理器注入 HandlerMap

### 工具调用分发区（中上）
这是运行时每次收到模型 tool_calls 后的**核心分发逻辑**，按三步校验链展开：
1. **第一步菱形 `tools.get(tool)?`**：检查工具名是否在注册表中 → 未注册直接返回 `UNKNOWN_TOOL` 错误
2. **第二步菱形 `validateToolArguments?`**：通过 Ajv JSON Schema 校验工具参数 → 非法参数返回 `INVALID_TOOL_ARGUMENTS` 错误
3. **第三步菱形 `tool.scope?`**：根据工具定义中的 scope 字段分流：
   - `"plugin"` → 走左路，通过 `pluginToolBridge.requestPluginTool` 经 WebSocket 发送到插件端执行
   - `"backend"` → 走右路，通过 `backendHandlers.get()` 查找处理器在本地执行

### 插件端执行区（左下）
列出全部 4 个插件 scope 工具的**具体执行函数映射**：
- `read_current_note` → `adapter.getCurrentNotePath()` + `adapter.readNoteByPath(path)`（两步链式调用）
- `search_notes` → `adapter.searchNotes(query, topK)`，内部调用 `searchCombinedIndex` 执行关键词+向量并行检索
- `get_note_by_path` → `adapter.readNoteByPath(path)` 单步调用
- `propose_note_write` → `createWritePreview(proposal)`，内部调用 `createLineDiff()`（update_note 时）和 `createSummary()` + `createProposalId()`

所有插件端工具在执行前都经过**插件端二次 `validateToolArguments` 校验**，确保即使 WebSocket 传输中数据未被篡改也安全。

### 后端执行区（右下）
当前 MVP 仅有 1 个后端 scope 工具：
- `web_search` → `WebSearchProvider.search(query, limit)`，内部根据 Provider 类型（Disabled/Tavily/Mock）发起或不发起真实 HTTP 请求

### 结果汇聚与回填（底部）
四条插件工具路径和一条后端工具路径的结果**全部汇入 `tool_result` 节点**，统一经由 `messages.push({role:'tool', content})` 回填到 AgentRunner 的消息上下文。回填后箭头**回到 Runner**（形成循环），表示下一轮模型调用将继续使用更新后的消息列表。

### 安全设计体现
- 两次校验：分发区 `validateToolArguments`（后端校验）+ 插件端 `validateToolArguments`（二次校验）
- 错误不中断：每个工具调用失败（UNKNOWN_TOOL、INVALID_ARGUMENTS、TIMEOUT）都作为 tool_result 回填，让模型自行判断如何处理
- scope 隔离：plugin 工具必须经过 pluginBridge 和 WebSocket 才能到达插件端，后端不能直接调用 Vault API

## 数据流描述

**输入：** 模型返回的 `tool_calls` 数组，每个元素为 `{callId, tool, arguments}`

### 注册阶段

1. 经由 `getBuiltInToolDefinitions()` 获取 5 个 MVP 内置工具定义，每个包含 name、description、parameters（JSON Schema）、scope、readOnly、requiresConfirmation
2. 经由 `createToolRegistry(pluginBridge?)` 初始化注册器：
   - 遍历工具定义 `tools.set(tool.name, tool)` 逐个注册
   - 初始化空的 `backendHandlers` Map（用于后端作用域工具）
   - 返回 `{registerBackendHandler, execute, listTools}` 三个方法
3. 经由 `createBackendRuntime(options)` 完成运行时组装：
   - `createToolRegistry(options.pluginBridge)` 创建注册器
   - `toolRegistry.registerBackendHandler("web_search", async (args) => webSearchProvider.search(...))` 注册后端处理器
   - `createAgentRunner({provider, toolRegistry, maxToolLoops})` 创建运行器注入注册器
4. `listTools()` 返回所有工具定义的副本，用于注入到 Provider.chat() 的 tools 参数

### 分发层 — 入口校验

5. 经由 `AgentRunner.run()` 收到 `ProviderResponse {type:"tool_calls"}` 后，遍历每个 toolCall
6. 调用 `ToolRegistry.execute(call)` 进入分发逻辑：

#### 步骤A：工具存在性校验
- `tools.get(call.tool as ToolName)` 在注册表 Map 中查找
- 若不存在：返回 `{ok:false, error: createKnoMateError("UNKNOWN_TOOL", `未知工具: ${call.tool}`)}`

#### 步骤B：参数 JSON Schema 校验
- 调用 `validateToolArguments(tool.name, call.arguments)`：
  - `isToolName(tool)` 通过 `Object.prototype.hasOwnProperty.call(toolArgumentSchemas, tool)` 确认工具名
  - `getCompiledValidator(name, schema)` 查找或创建 Ajv 编译实例（缓存复用）
  - `validate(args)` 执行 JSON Schema 校验
  - 若非法：格式化 Ajv errors 并返回 `{ok:false, error: createKnoMateError("INVALID_TOOL_ARGUMENTS", formattedErrors)}`

### 分发层 — 插件作用域工具（scope = "plugin"）

7. 判断 `tool.scope === "plugin"`，进入插件工具分支：
   - 先检查 `pluginBridge` 是否存在，不存在则返回 `{ok:false, error: createKnoMateError("WEBSOCKET_DISCONNECTED", ...)}`

8. 经由 `PluginToolBridge.requestPluginTool(call)` 执行桥接：
   - `pending.set(callId, resolve)` 将 Promise 的 resolve 存入挂起 Map
   - `setTimeout(timeoutMs, ...)` 设置超时计时器，超时后自动 resolve 为 `PLUGIN_TOOL_TIMEOUT` 错误
   - `sendToolCall(call)` 通过上层注入的回调发送 WebSocket `tool_call` 事件

#### 插件端执行子过程

9. 插件端 `KnoMateClientController.receive()` 收到 `tool_call` 事件
10. 经由 `dispatchToolCall(event, state, hooks)` 处理：
    - 检查 `hooks.executeTool` 是否存在，不存在则设置错误状态返回
    - 组装 `ToolCallEnvelope {taskId, callId, tool, arguments}`
    - 调用 `hooks.executeTool(call)`

11. 经由 `PluginToolExecutor.execute(call)` 按工具名分支执行：

| 工具 | 核心调用 | 参数 | 成功产出 |
|---|---|---|---|
| `read_current_note` | `adapter.getCurrentNotePath()` → `adapter.readNoteByPath(path)` | 无参数 | `{path, content}` |
| `search_notes` | `adapter.searchNotes(query, topK)` | query: string, topK?: number | `{matches: SearchNoteResult[]}` |
| `get_note_by_path` | `adapter.readNoteByPath(path)` | path: string | `{path, content}` |
| `propose_note_write` | `createWritePreview(proposal)` | action, targetPath, content, previousContent? | `{preview: WritePreview}` |

12. 每个工具执行前都经过插件端二次 `validateToolArguments(tool, args)` 校验
13. `read_current_note` 无当前文件时返回 `NO_ACTIVE_NOTE` 错误
14. `get_note_by_path` 文件不存在时返回 `NOTE_NOT_FOUND` 错误

#### 结果回传

15. `PluginToolExecutor` 返回 `ToolResultEnvelope {taskId, callId, ok, result/error}`
16. 插件端将结果通过 WebSocket `tool_result` 事件发回后端
17. 后端 `PluginToolBridge.resolveToolResult(result)`：
    - `pending.get(result.callId)` 获取挂起的 resolve 函数
    - `pending.delete(result.callId)` 清理 Map
    - `resolve(result)` 解决 Promise

### 分发层 — 后端作用域工具（scope = "backend"）

18. 判断 `tool.scope === "backend"`，进入后端工具分支：
    - `backendHandlers.get(tool.name)` 查找已注册的处理器
    - 若未注册：返回 `{ok:false, error: createKnoMateError("UNKNOWN_TOOL", ...)}`
19. 经由 `handler(args, call)` 执行具体逻辑：
    - `web_search` → `WebSearchProvider.search(String(args.query), args.limit)` → 返回 `{ok:true, result:{results}}` 或 `{ok:false, error: WEB_SEARCH_DISABLED}`

### 结果回填

20. 每条工具结果均为 `ToolResultEnvelope {taskId, callId, ok, result?, error?}`
21. 经由 `AgentRunner` 内部 `messages.push({role:"tool", toolCallId: callId, content: JSON.stringify(result)})` 序列化回填
22. 若还有未执行的 toolCalls 或模型可能继续调用工具，循环继续

**输出：** 更新后的 messages 数组（含 tool role 消息），供下一轮 `Provider.chat()` 使用

### 工具概览

| 工具 | scope | 执行位置 | 读写 | 需确认 | 核心函数 |
|---|---|---|---|---|---|
| `read_current_note` | plugin | 插件端 | 读 | 否 | `getCurrentNotePath` + `readNoteByPath` |
| `search_notes` | plugin | 插件端 | 读 | 否 | `searchNotes` → `searchCombinedIndex` |
| `get_note_by_path` | plugin | 插件端 | 读 | 否 | `readNoteByPath` |
| `web_search` | backend | 后端 | 读 | 否 | `WebSearchProvider.search` |
| `propose_note_write` | plugin | 插件端 | 写建议 | 是 | `createWritePreview` + `createLineDiff` |
