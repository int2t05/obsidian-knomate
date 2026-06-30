# 后端启动与生命周期流程

## Mermaid 图

```mermaid
flowchart TD
    subgraph PluginLifecycle["插件生命周期"]
        Load["KnoMatePlugin.onload()"] --> LoadSettings["loadData + mergeKnoMateSettings"]
        LoadSettings --> Register["registerKnoMatePluginFeatures<br/>注册视图/设置页/命令"]
        Register --> StartBackend["BackendProcessManager<br/>startBackend"]
    end

    subgraph BackendStart["后端启动"]
        StartBackend --> PortCheck{"端口可用?"}
        PortCheck -->|否| Reuse["复用已有端口"]
        PortCheck -->|是| Spawn["child_process.spawn<br/>'node backend/index.js'"]
        Spawn --> WaitPort["轮询等待端口监听"]
        WaitPort --> Ready["进程就绪"]
        Reuse --> Ready
    end

    subgraph BackendInit["后端运行时初始化"]
        BackendEntry["backend/src/index.ts"] --> CreateProvider["createProviderFromEnv<br/>OllamaProvider / OpenAICompatibleProvider"]
        BackendEntry --> CreateSearch["createWebSearchProvider<br/>Disabled / Tavily"]
        BackendEntry --> CreateBridge["createPluginToolBridge<br/>timeoutMs + sendToolCall"]
        BackendEntry --> CreateRuntime["createBackendRuntime<br/>ToolRegistry + AgentRunner 组装"]
        CreateRuntime --> StartWS["startKnoMateWebSocketServer<br/>监听端口, 等待连接"]
    end

    subgraph Connection["WebSocket 连接"]
        WSConnect["KnoMateClient 连接<br/>ws://127.0.0.1:{port}"] --> ReadyEvent["收到 ready 事件<br/>connectionId"]
        ReadyEvent --> Connected["state.connection = 'connected'"]
        Connected --> Heartbeat["定期 heartbeat"]
        Heartbeat --> HBEcho["服务端回复 ready"]
    end

    subgraph Shutdown["关闭流程"]
        Unload["KnoMatePlugin.onunload()"] --> CloseWS["关闭 WebSocket"]
        CloseWS --> StopProc["BackendProcessManager<br/>stopBackend"]
        StopProc --> Kill["process.kill(pid)"]
    end

    subgraph Reconnect["重连机制"]
        Disconnect["WebSocket 断开"] --> Reconnecting["state = 'reconnecting'"]
        Reconnecting --> Retry["退避重试连接"]
        Retry -->|成功| Replay["重放队列消息<br/>同步会话上下文"]
        Retry -->|持续失败| WaitRetry["等待后重试"]
    end
```

## 图说明

该图完整展示了 KnoMate 系统从 Obsidian 插件加载到正常运行再到关闭的**全生命周期**，按时间顺序分为六个子图。

### 插件生命周期区（顶部）
系统启动的入口链：
- **KnoMatePlugin.onload()** 是 Obsidian 调用的插件入口函数
- 首先执行 `loadData()` 从 Obsidian data.json 读取保存的设置 + `mergeKnoMateSettings()` 合并默认值和用户设置
- 设置就绪后通过 `registerKnoMatePluginFeatures()` 注册三项核心能力：侧边栏视图（KnoMateView）、设置页（KnoMateSettingTab）、三个用户命令（Open Chat / Rebuild Index / Show Index Status）
- 最后调用 `BackendProcessManager.startBackend` 启动后端子进程

### 后端启动区（中上）
后端子进程的生命周期管理：
- 第一个决策点 **端口可用?**：检查 `127.0.0.1:{port}` 是否已有服务在监听
  - 若**已有**服务（端口被占用）→ 直接复用，跳过启动
  - 若**无**服务 → 调用 `child_process.spawn('node', ['backend/index.js'], {env})` 创建子进程，注入所有环境变量（模型配置、搜索配置、端口等）
- 子进程启动后进入 **轮询等待端口监听** 阶段（循环尝试连接直到成功或超时）
- 就绪后产出 `{port, pid}`

### 后端运行时初始化区（中上偏右）
展示后端子进程内部的初始化流程（`backend/src/index.ts` 入口）：
- **四条并行初始化线**：
  1. `createProviderFromEnv()` → 根据环境变量创建 OllamaProvider 或 OpenAICompatibleProvider
  2. `createWebSearchProvider()` → 根据 WEB_SEARCH_ENABLED 创建 Disabled 或 Tavily
  3. `createPluginToolBridge()` → 创建插件工具桥（超时 + WebSocket 发送回调）
  4. 三条线汇入 `createBackendRuntime()` → 内部创建 ToolRegistry + 注册后端处理器 + 创建 AgentRunner
- 最后调用 `startKnoMateWebSocketServer()` → 监听端口，等待插件端连接

### WebSocket 连接区（中部）
连接建立与保活：
- 插件端 `KnoMateClient` 发起 `ws://127.0.0.1:{port}` 连接
- 连接成功后服务端发送 `ready` 事件（含随机 connectionId）
- 插件端收到后设置 `state.connection = 'connected'`，聊天入口变为可用
- 连接建立后进入持续的 **定期 heartbeat** 循环：插件端发送 heartbeat → 服务端回复 ready，保持连接活跃

### 关闭流程区（中下）
插件卸载时（用户禁用或 Obsidian 退出）的**逆序清理**：
- `KnoMatePlugin.onunload()` → 先关闭 WebSocket 连接 → 再调用 `BackendProcessManager.stopBackend()` → `process.kill(pid)` 终止子进程
- 清理顺序确保先断开通信再杀进程，避免残留状态

### 重连机制区（底部）
这是一个**独立的异常处理分支**，与正常流程并行存在：
- 触发条件：WebSocket 连接意外断开（网络问题、后端崩溃等）
- 状态立即设为 `'reconnecting'`
- 进入**退避重试**循环：逐步增加重试间隔
- **成功分支**：重连成功后 `重放队列消息`（将断线期间积压的 user_message、tool_result、write_decision 重新发送）+ `同步会话上下文`（恢复断线前的对话状态）
- **持续失败分支**：保持 reconnecting 状态，UI 显示断线提示，等待人工介入

### 六个子图的关系
- PluginLifecycle → BackendStart → BackendInit → Connection 是**正向启动链路**
- Shutdown 是**逆向关闭链路**（与启动链路对称但反向）
- Reconnect 是 Connection 的**异常恢复分支**，随时可能被触发

## 数据流描述

### 流程A：插件端初始化

**输入：** Obsidian 加载 KnoMate 插件

1. 经由 `KnoMatePlugin.onload()` 启动插件生命周期：
   - `this.loadData()` 读取 Obsidian data.json 中保存的设置 → `Partial<KnoMateSettings> | null`
   - `createDefaultKnoMateSettings()` 创建含所有安全默认值的设置对象
   - `mergeKnoMateSettings(defaults, saved)` 合并用户设置覆盖默认值
2. 经由 `registerKnoMatePluginFeatures(this, features)` 注册插件能力：
   - `registerView("knomate-view", createView)` 注册侧边栏视图
   - `addSettingTab(createSettingTab)` 注册设置页
   - `addCommand({id:"open-chat", name:"KnoMate: Open Chat", callback: openChat})` 注册打开聊天命令
   - `addCommand({id:"rebuild-index", name:"KnoMate: Rebuild Index", callback: rebuildIndex})`
   - `addCommand({id:"show-index-status", name:"KnoMate: Show Index Status", callback: showIndexStatus})`

### 流程B：后端子进程管理

3. 经由 `BackendProcessManager.startBackend(config)` 管理后端子进程：
   - 读取插件设置中的 `backendPort` 和 `backendScriptPath`
   - 端口可用性检查：尝试连接 `127.0.0.1:{port}`，若能连通则复用已有服务
   - 若无可用服务，调用 `child_process.spawn('node', ['backend/index.js'], {env})` 创建子进程
   - 环境变量注入：`KNOMATE_BACKEND_HOST`、`KNOMATE_BACKEND_PORT`、`OLLAMA_BASE_URL`、`OLLAMA_MODEL`、`OPENAI_COMPATIBLE_BASE_URL`、`OPENAI_COMPATIBLE_API_KEY`、`OPENAI_COMPATIBLE_MODEL`、`WEB_SEARCH_ENABLED`、`WEB_SEARCH_PROVIDER`、`WEB_SEARCH_API_KEY`
   - 轮询等待端口进入监听状态（尝试连接直到成功或超时）
   - 记录子进程 PID 和日志文件路径
   - 产出 `{port, pid}`
4. 分支：若后端启动失败，经由 `KnoMateView` 显示连接失败图标、日志路径和手动重试按钮

### 流程C：后端服务启动

5. 后端入口经由 `backend/src/index.ts` 读取环境变量配置：
   - 调用 `createProviderFromEnv()` 根据 `OPENAI_COMPATIBLE_API_KEY` 或 `OLLAMA_BASE_URL` 配置决定创建哪个 Provider
   - 调用 `createWebSearchProvider()`：`WEB_SEARCH_ENABLED === "true"` 且 Provider 为 tavily 时创建 `TavilyWebSearchProvider`，否则 `createDisabledWebSearchProvider()`
   - 调用 `createPluginToolBridge({timeoutMs, sendToolCall})` 创建插件工具桥，注入发送回调
6. 经由 `createBackendRuntime({provider, webSearchProvider, maxToolLoops, pluginBridge})` 组装运行时：
   - 内部调用 `createToolRegistry(pluginBridge)` 注册全部 5 个工具
   - 内部调用 `toolRegistry.registerBackendHandler("web_search", async (args) => webSearchProvider.search(...))` 绑定后端搜索
   - 内部调用 `createAgentRunner({provider, toolRegistry, maxToolLoops})` 创建运行器
7. 经由 `startKnoMateWebSocketServer({host, port, runner})` 启动 WebSocket 服务：
   - `new WebSocketServer({host, port})` 创建 ws 服务
   - `server.once("listening", resolve)` 等待监听就绪
   - 每个新连接 `socket.on("connection")`：
     - 立即发送 `{event:"ready", connectionId: randomUUID()}`
     - 注册 `socket.on("message")` 处理 incoming 事件（heartbeat、user_message）

### 流程D：WebSocket 连接与握手

8. 插件端经由 `createKnoMateClientController(chatState, hooks)` 创建客户端控制器：
   - 初始状态：`connection: "disconnected"`
   - TODO: 接入真实 WebSocket transport，调用 `new WebSocket(url)` 建立连接
9. 连接建立后的事件处理链：
   - 后端 `send(JSON.stringify({event:"ready", connectionId}))`
   - 插件端 `receive(event)` → `event.event === "ready"` → `state.connection = "connected"`

### 流程E：心跳保活

10. 插件端定期（如每 30 秒）发送 `heartbeat` 事件
11. 后端 `websocketServer` 内 `socket.on("message")` 处理：
    - `parseClientMessage(raw)` 解析 JSON
    - `validateEventEnvelope(parsed.value)` 校验合法性
    - 匹配 `parsed.value.event === "heartbeat"` → 回复 `{event:"ready", connectionId:"heartbeat"}`

### 流程F：重连处理

12. WebSocket 连接断开时（`onclose` 触发）：
    - `KnoMateClient` 设置 `state.connection = "reconnecting"`
    - 启动退避重连定时器（逐步增加间隔）
    - 重连成功后：
      - 重放队列中待发送的 `user_message`、`tool_result`、`write_decision` 事件
      - 将本地保存的会话上下文通过 WebSocket 重新同步给后端（TODO: 实现 messageHistoryStore 恢复）
    - 重连持续失败：保持 reconnecting 状态，UI 显示断开提示

### 流程G：插件卸载

13. 经由 `KnoMatePlugin.onunload()` 清理资源：
    - 调用 WebSocket `close()` 断开连接
    - 调用 `BackendProcessManager.stopBackend()`：
      - 向子进程发送 `SIGTERM` 信号（或 Windows 上 `process.kill(pid)`）
      - 等待子进程 exit 事件
      - 清理内存中的 PID 和端口记录
14. 插件生命周期结束

**输出：** 后端服务停止，WebSocket 关闭，子进程终止，所有资源已释放

### 失败模式与缓解

| 失败场景 | 检测方式 | 处理函数 | 用户可见表现 |
|---|---|---|---|
| 后端启动失败 | spawn error 或端口超时未监听 | `BackendProcessManager.startBackend()` | 连接图标红色，显示日志路径和重试按钮 |
| WebSocket 断开 | `onclose` 事件 | `KnoMateClient` 重连逻辑 | 状态 "reconnecting"，当前任务标记 failed |
| 后端运行时崩溃 | 子进程 exit code ≠ 0 | `BackendProcessManager` 监听 exit 事件 | 可自动重启一次，之后提示手动处理 |
| 端口被占用 | `startBackend` 端口检查 | 复用已有服务或提示冲突 | 尝试连接已有端口，显示端口冲突提示 |
| 心跳超时 | 服务端长时间无 heartbeat | 服务端可配置 heartbeat 超时断开 | 触发重连流程 |
