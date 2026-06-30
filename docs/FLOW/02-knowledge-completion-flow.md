# 知识补全任务流程

## Mermaid 图

```mermaid
flowchart LR
    subgraph Input["输入"]
        User["👤 用户输入<br/>'补全当前笔记关于X的知识'"]
    end

    subgraph Agent["后端 Agent Runtime"]
        Runner["AgentRunner<br/>模型+工具循环"]
        Provider["Provider<br/>Ollama/OpenAI兼容"]
    end

    subgraph Tools["工具调用"]
        Search["search_notes<br/>插件端 · 读"]
        Web["web_search<br/>后端 · 可选"]
        Write["propose_note_write<br/>插件端 · 写建议"]
    end

    subgraph Index["插件端索引"]
        KIdx["KeywordIndex<br/>关键词倒排"]
        VIdx["VectorIndex<br/>向量语义"]
        Combined["searchCombinedIndex<br/>两路合并去重"]
    end

    subgraph Writeback["写回链路"]
        Preview["writePreview<br/>createWritePreview"]
        Diff["diffPreview<br/>createLineDiff"]
        Confirm["用户确认"]
        VaultWrite["vaultWriter<br/>Vault API 写入"]
    end

    Input --> Runner
    Runner <-->|tool_calls / tool_result| Provider
    Runner --> Search
    Runner --> Web
    Runner --> Write

    Search --> KIdx
    Search --> VIdx
    KIdx --> Combined
    VIdx --> Combined
    Combined -->|检索结果回填| Runner

    Write --> Preview
    Preview -->|update_note| Diff
    Preview --> Confirm
    Confirm -->|accepted| VaultWrite
    Confirm -->|rejected| Cancel["取消写入"]
```

## 图说明

该图展示了一次知识补全任务的**完整端到端流程**，从左到右分为五个子图（subgraph），每个代表一个独立的处理阶段。

### 输入区（左上）
`用户输入` 节点发起整个流程。用户在 Obsidian 侧边栏输入 "补全当前笔记关于X的知识"，消息通过 WebSocket 进入后端。

### Agent Runtime 区（中上）
这是流程的核心调度中心：
- **AgentRunner** 节点是工具循环的控制器，它是一个双向节点：一方面调用 `Provider`（Ollama 或 OpenAI 兼容 API）获取模型的 reasoning 结果，另一方面接收 Provider 返回的 `tool_calls`（模型判断需要调用的工具）
- `Runner <--> Provider` 之间的**双向虚线箭头**表示多轮交互：每轮 Runner 把 messages + tool results 发给 Provider，Provider 返回下一步的 tool_calls 或最终回答

### 工具调用区（中间）
Runner 根据模型决策，分三路调用工具：
- **search_notes**（插件端 · 读）→ 进入左侧索引区的检索流程
- **web_search**（后端 · 可选）→ 仅当用户启用联网搜索时可用，直接在本地执行
- **propose_note_write**（插件端 · 写建议）→ 进入右侧写回链路

这三个工具通常在知识补全任务中按顺序调用：先检索，再生成写回建议，最后给最终回答。

### 索引区（左下）
`search_notes` 触发的检索流程横向展开：
- `search_notes` → 同时调用 **KeywordIndex**（关键词倒排索引）和 **VectorIndex**（向量语义索引）
- 两路结果汇入 **searchCombinedIndex** 进行去重合并（以 `path#heading` 为键）
- 合并后的结果**回填**给 Runner，供下一轮模型调用使用

### 写回链路区（右下）
`propose_note_write` 触发的写回确认流程纵向展开：
- **writePreview** 节点调用 `createWritePreview()` 生成预览数据
- 若操作为 `update_note`，分支进入 **diffPreview** 调用 `createLineDiff()` 生成行级 diff
- 预览数据（含摘要、diff、来源引用）通过 WebSocket 下发到插件 UI，展示给用户
- **用户确认** 是最终决策点：`accepted` 走向 `vaultWriter` 调用 Obsidian Vault API 实际写入，`rejected` 走向 `取消写入`

### 流程时序
整个流程通常经历 3 轮模型调用：
1. 首轮：模型决定调用 `search_notes` 检索相关笔记
2. 次轮：模型基于检索结果调用 `propose_note_write` 生成写回建议
3. 末轮：模型综合所有工具结果，输出带来源引用的最终回答

## 数据流描述

**输入：** 用户输入知识补全指令，如 "补全当前笔记关于柏拉图洞穴比喻的知识"

### 接入层 — 消息接收

1. 经由 `KnoMateView` 输入组件获取用户文本，产出 `user_message` 事件内容
2. 经由 `KnoMateClient.sendUserMessage(content)` 通过 WebSocket 发送，产出序列化 JSON

### 传输层 — 后端消息入口

3. 经由 `startKnoMateWebSocketServer()` 内 `socket.on("message")` 接收数据
4. 经由 `parseClientMessage(raw)` 解析 JSON，产出事件对象
5. 经由 `validateEventEnvelope(parsed.value)` 校验合法事件，产出校验通过的事件

### 业务层 — Agent 任务初始化

6. 经由 `new AgentLoop(runner, events)` 创建任务循环，产出 Loop 实例
7. 经由 `AgentLoop.runUserMessage(content, taskId)` 启动任务：
   - 先调用 `events.onStatus("calling_model")` → 插件 UI 展示 "calling_model" 状态

### 业务层 — 模型工具循环（第1轮：本地检索）

8. 经由 `AgentRunner.run({messages})` 进入循环
9. 经由 `OllamaProvider.chat()` 或 `OpenAICompatibleProvider.chat()` 发送消息列表和工具列表：
   - Ollama 路径：`POST {baseUrl}/api/chat` → 解析 `message.tool_calls`，通过 `normalizeArguments()` 统一参数格式
   - OpenAI 路径：`POST {baseUrl}/chat/completions` → 解析 `choices[0].message.tool_calls`，`maskSecret()` 脱敏错误信息
   - 产出 `ProviderResponse {type:"tool_calls", toolCalls:[{callId, tool:"search_notes", arguments:{query:"柏拉图洞穴比喻", topK:8}}]}`
10. 经由 `ToolRegistry.execute(call)` 分发工具调用：
    - `tools.get("search_notes")` 确认已注册
    - `validateToolArguments("search_notes", args)` 校验：`query` 必填且 minLength≥1，`topK` 可选 1-20
    - `tool.scope === "plugin"` → 转交 `PluginToolBridge.requestPluginTool(call)`
11. 经由 `PluginToolBridge.requestPluginTool(call)` 桥接：
    - `pending.set(callId, resolve)` 创建挂起 Promise
    - `setTimeout(timeoutMs)` 设置超时（超时返回 `PLUGIN_TOOL_TIMEOUT`）
    - `sendToolCall(call)` 发送 WebSocket `tool_call` 事件
12. 插件端经由 `KnoMateClientController.receive()` 收到 `tool_call`：
    - `dispatchToolCall(event, state, hooks)` 检查 `hooks.executeTool` 是否存在
    - 调用 `PluginToolExecutor.execute(call)`：
      - 插件端二次 `validateToolArguments("search_notes", call.arguments)` 校验
      - 调用 `adapter.searchNotes(query, topK)`

#### 索引检索子流程

13. 经由 `searchCombinedIndex({query, topK, keywordSearch, vectorSearch})` 执行组合检索：
    - **关键词路径**：`keywordSearch(query, topK)` → `KeywordIndex.search()`：
      - `tokenize(query)` 分词（CamelCase分割、下划线替换、中文二元组）
      - `inverted.get(token)` 倒排查找
      - `scores.set(id, score+1)` TF 计分
      - 产出 `KeywordSearchResult[]`
    - **向量路径**：`vectorSearch(query, topK)` → `VectorIndex.search()`：
      - `EmbeddingProvider.embedTexts([query])` 生成查询向量
      - `entries.map(cosineSimilarity(queryVector, entry.vector))` 余弦相似度
      - 产出 `VectorSearchResult[]`
    - **合并去重**：以 `path#heading` 为键执行 `upsertResult()`：
      - 同位置两路命中 → 分数相加，`sourceType = "keyword+vector"`
      - 单路命中 → 保持原 sourceType
    - `sort(score desc).slice(topK)` 最终排序截断
14. 产出 `tool_result {ok:true, result:{matches:[{path, title, heading, snippet, score, sourceType}]}}`
15. 经由 `KnoMateClient` 通过 WebSocket `tool_result` 发回后端
16. 后端 `PluginToolBridge.resolveToolResult(result)` 匹配 `callId`，解决挂起 Promise
17. AgentRunner 执行 `messages.push({role:"tool", toolCallId, content: JSON.stringify(result)})`

### 业务层 — 模型工具循环（第2轮：生成写回建议）

18. `AgentRunner` 继续调用 `Provider.chat()`，当前 messages 已含检索结果
19. 模型分析检索内容后返回 `tool_calls: [{tool:"propose_note_write", arguments}]`
20. 走同样的分发链路：`ToolRegistry` → `PluginToolBridge` → WebSocket `tool_call` → `PluginToolExecutor`
21. 经由 `createWritePreview(proposal)` 生成写回预览：
    - 若 `action === "update_note"`：调用 `createLineDiff(previousContent, content)` 生成行级 diff
    - `createSummary(content)` 取前三行非空行作为摘要
    - `createProposalId(proposal)` 通过 `hash("action:path:content")` 生成唯一 ID
    - 产出 `WritePreview {proposalId, action, operation, targetPath, content, summary, sources, diff}`

### 业务层 — 模型工具循环（第3轮：最终回答）

22. 写回建议回填后，AgentRunner 再次调用 `Provider.chat()`
23. 模型基于所有上下文生成最终回答，返回 `ProviderResponse {type:"final", content:"已生成知识补全草稿，请确认写入..."}`
24. content 中必须包含本地来源引用（笔记标题/路径）和网络来源引用（URL）

### 输出层 — 状态与写回预览下发

25. 经由 `AgentLoop.events.onMessage(content)` 发送最终回答 → WebSocket `message` 事件
26. 后端通过 WebSocket 发送 `write_preview {taskId, preview}` 事件
27. 插件端经由 `KnoMateClientController.receive()` 处理：
    - 设置 `state.pendingWritePreview = preview`
    - `reduceChatEvent(state, {event:"task_status", status:"waiting_write_confirm"})`
28. 经由 `KnoMateView` 渲染写回确认 UI：显示目标路径、操作类型、内容摘要（前三行）、diff（若为修改）、来源引用列表

### 输出层 — 用户确认与写回执行

29. 用户点击"确认"或"取消"后，经由 `KnoMateView` 调用 `sendWriteDecision({proposalId, accepted: boolean})`
30. 经由 `createVaultWriter(vault).write(decision)` 执行写入：
    - **分支 accepted=false**：返回 `{ok:false, error: WRITE_REJECTED}`，Vault 不变
    - **分支 create_note**：`vault.exists?(targetPath)` 检查 → 不存在则 `vault.create(path, content)`
    - **分支 append_to_current_note**：`vault.read(targetPath)` 读原文 → `vault.modify(path, prev+"\n"+content)`
    - **分支 update_note**：`vault.modify(targetPath, content)` 直接替换
    - 所有操作在 try/catch 内执行，异常返回 `VAULT_WRITE_FAILED`
31. 写入成功返回 `{ok:true, path}`，失败返回 `{ok:false, error}`

**输出：** Vault 中新建/更新了笔记文件，包含结构化 Markdown 内容和来源引用
