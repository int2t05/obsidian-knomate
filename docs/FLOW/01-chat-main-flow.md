# 用户对话主流程

## Mermaid 图

```mermaid
flowchart TD
    User["👤 用户"] -->|输入消息| Sidebar["KnoMateView 侧边栏"]
    Sidebar -->|reduceChatEvent| ChatState["chatState 状态层"]
    ChatState -->|sendUserMessage| WSClient["KnoMateClient WebSocket客户端"]
    WSClient -->|WebSocket user_message| WSServer["websocketServer 后端入口"]

    WSServer -->|parseClientMessage<br/>validateEventEnvelope| AgentLoop["AgentLoop 任务生命周期"]
    AgentLoop -->|任务状态发布| WSServer
    AgentLoop -->|run| AgentRunner["AgentRunner 工具循环"]

    AgentRunner -->|chat| Provider["Provider<br/>Ollama / OpenAI兼容"]
    Provider -->|tool_calls| ToolRegistry["ToolRegistry 工具分发"]

    ToolRegistry -->|plugin scope| PluginBridge["pluginToolBridge 桥接"]
    PluginBridge -->|tool_call| WSClient
    WSClient -->|dispatchToolCall| PluginTools["pluginTools 执行器"]
    PluginTools -->|读Vault/检索索引| VaultAndIndex["Obsidian Vault + 本地索引"]
    PluginTools -->|tool_result| WSClient
    WSClient -->|WebSocket tool_result| PluginBridge

    ToolRegistry -->|backend scope| BackendHandler["BackendToolHandler<br/>web_search等"]

    ToolRegistry -->|结果回填| AgentRunner
    AgentRunner -->|final answer| AgentLoop
    AgentLoop -->|message / task_status| WSServer
    WSServer -->|WebSocket message| WSClient
    WSClient -->|reduceChatEvent| ChatState
    ChatState -->|更新UI| Sidebar
    Sidebar -->|渲染回复| User
```

## 图说明

该图展示了从用户输入一条消息到收到 Agent 回复的**完整双向数据流**，采用自上而下的 flowchart 布局。

### 左侧链路：上行（用户 → 后端）
图的左侧从 `用户` 节点开始，箭头向下传递：
- **用户** 在 `KnoMateView 侧边栏` 输入文本，触发 `reduceChatEvent()` 将 user 消息写入 `chatState 状态层`（纯状态，不操作 DOM）
- `chatState` 通过 `sendUserMessage()` 将消息交给 `KnoMateClient WebSocket客户端`，序列化为 `user_message` JSON 事件发送
- WebSocket 消息到达后端 `websocketServer 后端入口`，经过 `parseClientMessage()`（JSON 解析）和 `validateEventEnvelope()`（事件结构校验）两层过滤后，进入 `AgentLoop 任务生命周期`

### 中部链路：Agent 核心循环
`AgentLoop` 是任务编排中心，负责**任务状态发布**（通过 WebSocket 回到插件端更新 UI）和**调用 AgentRunner**：
- **AgentLoop** 调用 `AgentRunner.run()` 进入工具循环（最多 8 轮）
- `AgentRunner` 将消息和工具列表传给 `Provider`（Ollama 或 OpenAI 兼容），调用 `provider.chat()`
- `Provider` 返回两种结果之一：`type:"tool_calls"`（需要执行工具）或 `type:"final"`（最终回答）
- 若为工具调用，AgentRunner 调用 `ToolRegistry.execute()` 进入**工具分发层**

### 中部下方：工具分发双路
`ToolRegistry 工具分发` 根据 `tool.scope` 分两路：
- **plugin scope（左路）**：通过 `pluginToolBridge 桥接` 将 `tool_call` 通过 WebSocket 发回插件端 → `dispatchToolCall()` 路由到 `pluginTools 执行器` → 调用 Obsidian Vault API 或本地索引 → 返回 `tool_result` 原路返回
- **backend scope（右路）**：直接调用 `BackendToolHandler` 本地执行（如 `web_search`）
- 工具结果统一**结果回填**到 AgentRunner 的消息上下文

### 右侧链路：下行（后端 → 用户）
- `AgentRunner` 得到 `type:"final"` 后，将结果交给 `AgentLoop`
- `AgentLoop` 通过 `events.onMessage()` 和 `events.onStatus()` 回调，由 websocketServer 发送 `message` 和 `task_status` 事件
- 插件端 `KnoMateClient` 收到事件后调用 `reduceChatEvent()` 更新 `chatState`
- `KnoMateView` 订阅状态变化，渲染最终 Markdown 回复给用户

### 关键循环结构
图的中央形成环：`AgentRunner → Provider → ToolRegistry → (工具执行) → AgentRunner`，这个环最多执行 8 次（由 `maxToolLoops` 控制），每次模型可以请求新的工具调用，直到模型认为信息足够给出最终回答。

## 数据流描述

**输入：** 用户在侧边栏聊天输入框输入文本消息（例如 "帮我补全当前笔记的背景知识"）

### 接入层 — UI 与消息发送

1. 经由 `KnoMateView` 输入组件获取用户输入文本，产出原始消息字符串
2. 经由 `reduceChatEvent(state, {event:"user_message", content})` 将用户消息写入 ChatState，产出更新后的 `ChatState`（消息列表新增一条 user role 消息）
3. 经由 `KnoMateClient.sendUserMessage(content)` 通过 WebSocket 发送 `user_message` 事件，产出序列化 JSON

### 传输层 — 后端消息入口

4. 经由 `startKnoMateWebSocketServer()` 内 `socket.on("message")` 监听器接收原始字节
5. 经由 `parseClientMessage(raw)` 解析 JSON 字符串为 `Record<string, unknown>`。分支：若 JSON 解析失败，返回 `INVALID_JSON` 错误
6. 经由 `validateEventEnvelope(parsed.value)` 校验事件：
   - 检查 `event` 字段是否存在且为已知事件类型
   - 对 `message` / `delta` / `user_message` 事件检查 `content` 字段
   - 对 `error` 事件检查 `code` 和 `message`
   - 分支：未知事件返回 `INVALID_EVENT` 错误，缺失字段返回对应错误

### 业务层 — 任务初始化

7. 若事件为 `user_message`，检查 `options.runner` 是否存在。若无，返回 `MODEL_CONFIG_MISSING` 错误
8. 经由 `new AgentLoop(runner, events)` 创建任务生命周期管理器：
   - `events.onStatus(status)` 回调 → 发送 WebSocket `task_status` 事件
   - `events.onMessage(content)` 回调 → 发送 WebSocket `message` 事件
9. 经由 `AgentLoop.runUserMessage(content, taskId)` 触发任务执行：
   - 先调用 `this.events.onStatus("calling_model")` → 插件端经由 `reduceChatEvent(state, {event:"task_status", status:"calling_model"})` 更新 UI

### 业务层 — AgentRunner 工具循环

10. 经由 `AgentRunner.run({messages})` 进入工具调用循环（最多 `maxToolLoops` 次，默认 8）：

**每轮循环：**
11. 经由 `AgentProvider.chat({messages, tools})` 调用模型 API：
    - 分支 `OllamaProvider.chat()`：发 POST 到 `{baseUrl}/api/chat`，解析 `tool_calls` 和 `message.content`
    - 分支 `OpenAICompatibleProvider.chat()`：发 POST 到 `{baseUrl}/chat/completions`，解析 `choices[0].message.tool_calls`
    - 统一返回 `ProviderResponse {type: "final" | "tool_calls", ...}`
    - 错误处理：`AbortController` 超时管理，catch 后返回 `MODEL_REQUEST_FAILED`

12. 若 `response.type === "tool_calls"`，对每个 toolCall 调用 `ToolRegistry.execute(call)`：
    - 步骤 A：`tools.get(tool)` 确认工具已注册 → 未知返回 `UNKNOWN_TOOL`
    - 步骤 B：`validateToolArguments(tool, args)` 经 Ajv JSON Schema 校验 → 非法返回 `INVALID_TOOL_ARGUMENTS`
    - 步骤 C：按 `tool.scope` 分发：
      - `"plugin"` → `PluginToolBridge.requestPluginTool(call)` → WebSocket `tool_call` → 插件端 `dispatchToolCall()` → `PluginToolExecutor.execute()` → 返回 `tool_result`
      - `"backend"` → `backendHandlers.get(tool)` → `BackendToolHandler(args, call)` 本地执行
    - 产出 `ToolResultEnvelope`

13. 经由 `AgentRunner` 内部 `messages.push({role:"tool", toolCallId, content: JSON.stringify(result)})` 回填上下文
14. 若 `loop` 计数达到 `maxToolLoops`，返回 `TOOL_LOOP_LIMIT_EXCEEDED` 错误
15. 若 `response.type === "final"`，退出循环

### 输出层 — 结果下发

16. AgentRunner 返回 `AgentRunnerResult {ok:true, content, toolResults}` 给 AgentLoop
17. 经由 `AgentLoop.events.onMessage(content)` 回调，后端发送 WebSocket `message` 事件
18. 经由 `AgentLoop.events.onStatus("completed")` 回调，后端发送 WebSocket `task_status` 事件
19. 插件端经由 `KnoMateClientController.receive()` 分发事件：
    - `message` → `reduceChatEvent(state, {event:"message", content})` → 流式内容落定，新增 assistant 消息
    - `task_status` → `reduceChatEvent(state, {event:"task_status", status})` → 更新任务阶段展示
20. 经由 `KnoMateView` 订阅状态变化，渲染助手回复到消息流

**输出：** 用户在侧边栏看到 Agent 的完整回复（Markdown 格式，含来源引用），任务状态显示 `completed`

### 关键分支

| 分支场景 | 触发条件 | 处理函数 | 结果 |
|---|---|---|---|
| 后端未配置 Runner | `options.runner` 为 undefined | websocketServer 内联判断 | 返回 `MODEL_CONFIG_MISSING` 错误 |
| 模型请求失败 | `provider.chat()` throw | AgentRunner catch 块 | 返回 `MODEL_REQUEST_FAILED` |
| 工具循环超限 | loop 达到 maxToolLoops | AgentRunner 循环判断 | 返回 `TOOL_LOOP_LIMIT_EXCEEDED` |
| 用户取消任务 | 插件发送 cancel_task | AgentLoop 中断 | 状态标记 `cancelled` |
| 非法 JSON | parseClientMessage 失败 | websocketServer | 返回 `INVALID_JSON` |
