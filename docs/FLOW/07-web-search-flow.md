# 联网搜索流程

## Mermaid 图

```mermaid
flowchart TD
    subgraph Config["搜索配置"]
        EnvConfig["createWebSearchProvider(config)"] --> CheckEnabled{"WEB_SEARCH_ENABLED?"}
        CheckEnabled -->|false| Disabled["createDisabledWebSearchProvider<br/>search() → WEB_SEARCH_DISABLED<br/>永不发起外部请求"]
        CheckEnabled -->|true + tavily| CheckKey{"apiKey 存在?"}
        CheckKey -->|否| Disabled
        CheckKey -->|是| Tavily["createTavilyWebSearchProvider<br/>name='tavily'"]
        CheckEnabled -->|测试| Mock["createMockWebSearchProvider<br/>返回固定 URL 示例结果"]
    end

    subgraph Runtime["运行时注册"]
        Tavily --> BackendRuntime["createBackendRuntime"]
        Disabled --> BackendRuntime
        Mock --> BackendRuntime
        BackendRuntime -->|registerBackendHandler| Registry["ToolRegistry<br/>web_search 后端处理器"]
    end

    subgraph Execution["搜索执行"]
        ModelCall["模型返回 tool_calls"] -->|web_search| Registry
        Registry -->|validateToolArguments| Validate["JSON Schema 校验<br/>query: 必填 string<br/>limit: 可选 1-10"]
        Validate --> Handler["BackendToolHandler<br/>webSearchProvider.search(query, limit)"]
        
        Handler --> ProviderCheck{"Provider 类型?"}
        
        ProviderCheck -->|Disabled| ErrDisabled["{ok:false<br/>error: WEB_SEARCH_DISABLED}"]
        ProviderCheck -->|Tavily| TavilyCall["POST api.tavily.com/search<br/>Authorization: Bearer [apiKey]"]
        ProviderCheck -->|Mock| MockResults["固定 URL 结果<br/>example.com/search/{query}/{n}"]
        
        TavilyCall -->|成功| MapResults["results.map → WebSearchResult[]<br/>每条含 title, url, snippet"]
        TavilyCall -->|失败| MaskError["maskSecret(error, apiKey)<br/>脱敏后返回 WEB_SEARCH_REQUEST_FAILED"]
    end

    subgraph Backfill["结果回填"]
        MapResults --> ToolResult["ToolResultEnvelope<br/>{ok:true, result:{results}}"]
        MockResults --> ToolResult
        ErrDisabled --> ToolErr["ToolResultEnvelope<br/>{ok:false, error}"]
        MaskError --> ToolErr
        
        ToolResult --> ContextPush["messages.push({role:'tool', content})"]
        ToolErr --> ContextPush
        ContextPush --> NextRound["下一轮 Provider.chat()<br/>模型基于搜索结果回答"]
    end
```

## 图说明

该图从上到下分为四个子图，完整展示联网搜索从配置创建到结果回填的全链路。

### 搜索配置区（顶部）
系统启动时的一次性 Provider 创建流程，核心是**三重条件判断**：
- 第一重 **`WEB_SEARCH_ENABLED?`**：全局开关检查
  - `false`（默认）→ 直接走 **Disabled** 分支，创建 `DisabledWebSearchProvider`
  - `true + tavily` → 进入第二重检查
  - 测试 → 创建 `MockWebSearchProvider`，返回固定格式的示例 URL
- 第二重 **`apiKey 存在?`**：即使全局开关开启，API key 为空也回退到 Disabled
- 只有两层检查都通过，才创建真正的 `TavilyWebSearchProvider`

这个双保险机制确保：没有用户显式配置且提供 API key，绝对不会发起任何外部网络请求。

### 运行时注册区（中上）
三种 Provider 的**统一注入点**：
- 无论 Disabled、Tavily 还是 Mock，都通过 `createBackendRuntime` 注入
- `BackendRuntime` 内部调用 `registerBackendHandler("web_search", handler)` 将搜索 Provider 绑定到 ToolRegistry
- 这意味着工具调用层无需关心具体使用的是哪种 Provider，只需通过统一接口 `webSearchProvider.search(query, limit)` 调用

### 搜索执行区（中下）
运行时每次收到 `web_search` 工具调用的**实际执行路径**：
- 入口：**模型返回 tool_calls** 中提取 `web_search` 调用
- 经过 `ToolRegistry` 的三步标准流程：工具存在性校验 → `validateToolArguments` JSON Schema 校验（query 必填、limit 可选 1-10）→ 调用 BackendToolHandler
- Handler 调用 `webSearchProvider.search(query, limit)`，此时分流到 **Provider 类型?** 决策点：
  - **Disabled**：直接返回 `WEB_SEARCH_DISABLED` 错误，零网络调用
  - **Tavily**：发起 `POST https://api.tavily.com/search`，Header 中携带 `Authorization: Bearer [apiKey]`
    - 成功 → `results.map` 将原始响应映射为标准 `WebSearchResult[]`（每条含 title、url、snippet）
    - 失败 → `maskSecret()` 将 apiKey 在错误信息中替换为 `[redacted]`，返回 `WEB_SEARCH_REQUEST_FAILED`
  - **Mock**：返回 `example.com/search/{query}/{n}` 格式的固定结果

### 结果回填区（底部）
所有路径的**统一结果处理**：
- 成功路径（MapResults、MockResults）→ 包装为 `ToolResultEnvelope {ok:true, result:{results}}`
- 失败路径（ErrDisabled、MaskError）→ 包装为 `ToolResultEnvelope {ok:false, error}`
- 两种结果都通过 `messages.push({role:'tool', content})` 回填到消息上下文
- 下一轮 `Provider.chat()` 时模型收到搜索结果（或错误信息），基于此生成包含 URL 引用（或提示搜索不可用）的最终回答

### 安全设计体现
- **双重守卫**：`WEB_SEARCH_ENABLED` + `apiKey` 都不为空才启用
- **全路径脱敏**：Tavily 的 HTTP 错误和 JS 异常都经过 `maskSecret()` 处理
- **禁用零调用**：DisabledProvider 的 search() 函数体无任何网络操作
- **错误不泄露**：搜索失败以结构化 ToolResultEnvelope 返回，API key 不进入模型上下文

## 数据流描述

**输入：** 模型发出的 `web_search` 工具调用，参数为 `{query: string, limit?: number}`

### 配置层 — 搜索 Provider 创建

1. 经由 `createWebSearchProvider(config)` 根据运行时配置决定 Provider 类型：
   - 读取 `WEB_SEARCH_ENABLED` 环境变量（默认 `"false"`）
   - **分支 A（默认/关闭）**：`createDisabledWebSearchProvider()` — `name: "disabled"`, `search()` 直接返回 `{ok:false, error: createKnoMateError("WEB_SEARCH_DISABLED", "联网搜索未启用")}`
   - **分支 B（Tavily 已启用）**：`createTavilyWebSearchProvider({apiKey, fetch})` — `name: "tavily"`, `search()` 发起真实 HTTP POST
   - **分支 C（测试）**：`createMockWebSearchProvider()` — `name: "mock"`, `search()` 返回 `limit` 条 `https://example.com/search/{query}/{n}` 格式的固定结果

### 注册层 — 运行时绑定

2. 经由 `createBackendRuntime(options)` 将搜索 Provider 注入工具注册器：
   - `createToolRegistry(options.pluginBridge)` — 通过 `getBuiltInToolDefinitions()` 自动注册 `web_search` 工具定义（scope: "backend", readOnly: true, requiresConfirmation: false）
   - `toolRegistry.registerBackendHandler("web_search", async (args) => options.webSearchProvider.search(String(args.query), typeof args.limit === "number" ? args.limit : undefined))` 绑定处理器
3. `web_search` 工具的 JSON Schema：
   - `query`：required, type "string", minLength 1
   - `limit`：optional, type "integer", minimum 1, maximum 10

### 接入层 — 工具调用入口

4. 经由 `AgentRunner.run()` 循环内，模型根据任务判断需要联网信息，返回 `tool_calls: [{tool:"web_search", arguments:{query:"克莱因瓶拓扑性质", limit:5}}]`
5. 经由 `ToolRegistry.execute(call)` 分发：
   - `tools.get("web_search")` 确认工具定义已存在
   - `validateToolArguments("web_search", call.arguments)` 执行 Ajv JSON Schema 校验
   - 判断 `tool.scope === "backend"`，查 `backendHandlers.get("web_search")`

### 业务层 — 搜索执行

6. 经由注册的 `BackendToolHandler` 函数执行，调用 `WebSearchProvider.search(query, limit)` 接口方法

#### 分支 A — 搜索已禁用（DisabledWebSearchProvider）

7. `createDisabledWebSearchProvider().search()` 直接同步返回 `{ok:false, error: createKnoMateError("WEB_SEARCH_DISABLED", "联网搜索未启用")}`
8. 无任何 HTTP 请求发出
9. `ToolRegistry` 包装为 `ToolResultEnvelope {ok:false, error}` 返回给 `AgentRunner`
10. 模型从此工具结果得知搜索不可用，在回答中提示用户 "当前仅使用本地知识库，联网搜索未启用"

#### 分支 B — Tavily 搜索（TavilyWebSearchProvider）

7. `TavilyWebSearchProvider.search(query, limit)` 执行：
   - 内部先检查 `config.apiKey` 是否存在（空字符串视为缺失），缺失则返回 `WEB_SEARCH_DISABLED`
   - `limit` 值通过 `Math.max(1, Math.min(limit, 10))` 钳位到安全范围
8. 经由 `fetch("https://api.tavily.com/search", {method:"POST", headers:{Authorization:"Bearer {apiKey}", "content-type":"application/json"}, body: JSON.stringify({query, max_results: limit})})` 发起 HTTP POST
9. 解析响应：
   - 成功（`response.ok === true`）：
     - 解析 JSON 为 `TavilySearchResponse`
     - `.results.map(result => ({title: result.title, url: result.url, ...(result.content && {snippet: result.content})}))` 映射为 `WebSearchResult[]`
     - 返回 `{ok:true, results}`
   - 失败（`response.ok === false`）：
     - 提取 `body.error` 信息
     - 调用 `maskSecret(errorMessage, config.apiKey)` 将 apiKey 在错误文本中替换为 `[redacted]`
     - 返回 `{ok:false, error: createKnoMateError("WEB_SEARCH_REQUEST_FAILED", maskedMessage)}`
   - 异常（fetch throw）：
     - `catch(error)` 中调用 `maskSecret(String(error), config.apiKey)` 脱敏
     - 返回 `{ok:false, error: createKnoMateError("WEB_SEARCH_REQUEST_FAILED", maskedError)}`

### 回填层 — 结果写回上下文

10. `ToolRegistry` 包装结果为 `ToolResultEnvelope {taskId, callId, ok, result?/error?}`
11. `AgentRunner` 执行 `messages.push({role:"tool", toolCallId: callId, content: JSON.stringify(result)})`
12. 下一轮 `Provider.chat()` 时，模型收到包含搜索结果的上下文，基于此生成带 URL 引用的回答

**输出：**
- 成功：`WebSearchResponse {ok:true, results: [{title, url, snippet}]}` — 每条含标题、完整 URL、内容摘要
- 失败：`WebSearchResponse {ok:false, error: KnoMateError}` — 含脱敏后的错误码和消息

### 安全边界

| 边界 | 实现函数 | 机制 |
|---|---|---|
| 默认关闭 | `createWebSearchProvider()` | `WEB_SEARCH_ENABLED` 默认 `"false"`，不配置即禁用 |
| API key 不泄露 | `maskSecret(message, secret)` | 所有错误路径（HTTP 错误 + JS 异常）强制脱敏 |
| 关闭时零外部调用 | `DisabledWebSearchProvider.search()` | 函数体无任何 fetch/网络操作 |
| 结果必须含 URL | `TavilyWebSearchProvider.search()` 映射逻辑 | title 和 url 字段强制存在 |
| 用户可见提示 | 任务状态 | `web_searching` 状态告知用户数据正在外发 |
| query 长度控制 | JSON Schema | query minLength ≥1，防止空查询浪费调用 |
