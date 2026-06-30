# 写回确认与执行流程

## Mermaid 图

```mermaid
flowchart TD
    subgraph Agent["后端 Agent"]
        Model["模型调用"] -->|tool_calls| Registry["ToolRegistry"]
        Registry -->|propose_note_write| Bridge["pluginToolBridge"]
    end

    Bridge -->|WebSocket tool_call| Plugin["插件端"]

    subgraph PluginSide["插件端写回链路"]
        Executor["PluginToolExecutor<br/>execute"] --> Preview["writePreview<br/>createWritePreview"]
        
        Preview -->|action判定| DiffCheck{"action?"}
        DiffCheck -->|update_note| Diff["diffPreview<br/>createLineDiff"]
        DiffCheck -->|create/append| Summary["createSummary<br/>createProposalId"]
        Diff --> Summary
        
        Summary --> View["KnoMateView<br/>展示确认界面"]
    end

    View --> UserDecision{"用户决策"}
    
    UserDecision -->|拒绝| Rejected["返回 WRITE_REJECTED<br/>Vault 不变"]
    UserDecision -->|确认| Writer["vaultWriter.write"]

    subgraph VaultOps["Vault 写入操作"]
        Writer --> ActionCheck{"proposal.action"}
        ActionCheck -->|create_note| Create["vault.exists? 检查<br/>→ vault.create"]
        ActionCheck -->|append_to_current_note| Append["vault.read 读原内容<br/>→ vault.modify 追加"]
        ActionCheck -->|update_note| Update["vault.modify<br/>直接替换"]
    end

    Create --> Result["VaultWriteResult<br/>{ok:true, path}"]
    Append --> Result
    Update --> Result
    Rejected --> ErrorResult["{ok:false, error}"]
```

## 图说明

该图展示了一条写回建议从 Agent 生成到最终写入 Vault 或取消的**单向下行链路**，自上而下分为四个子图。

### 后端 Agent 区（顶部）
流程起点在 **模型调用** 节点：AgentRunner 的工具循环中，Provider 返回 `tool_calls` 包含了 `propose_note_write` 调用。
- `ToolRegistry` 执行工具存在性校验和参数 JSON Schema 校验后，将调用转交 `pluginToolBridge`
- `pluginToolBridge` 通过 WebSocket 将 `tool_call` 事件发送到**插件端**

### 插件端写回链路区（中上）
这是写回预览生成的核心处理区：
- **PluginToolExecutor** 节点接收 `tool_call`，组装 `WriteProposal` 结构体，调用 `createWritePreview()` 生成预览
- 第一个决策点 **action?**：根据 `proposal.action` 值分流：
  - `update_note`（修改已有笔记）→ 进入 **diffPreview**，调用 `createLineDiff()` 生成行级 diff 对比
  - `create_note`（新建笔记）或 `append_to_current_note`（追加笔记）→ 跳过 diff，直接进入摘要生成
- 两条分支汇合后经过 `createSummary()`（取前三行作为摘要文本）和 `createProposalId()`（生成唯一提案 ID）
- 最终预览数据（含 proposalId、action、targetPath、summary、sources、diff）通过 `KnoMateView 展示确认界面` 渲染给用户

### 用户决策点（中下）
**用户决策** 是菱形判断节点，两条出路：
- **拒绝** → `返回 WRITE_REJECTED`：Vault 完全不发生修改，写回流程终止
- **确认** → `vaultWriter.write`：进入实际写入执行

### Vault 写入操作区（底部）
`vaultWriter.write(decision)` 内部根据 `proposal.action` 做第二次分支判断：
- **create_note**：先调用 `vault.exists?` 检查目标路径是否已存在（防覆盖），通过后调用 `vault.create()` 创建新文件
- **append_to_current_note**：先调用 `vault.read()` 读取原文件全部内容，再调用 `vault.modify()` 将原内容 + 换行 + 新内容拼接写入
- **update_note**：直接调用 `vault.modify()` 用新内容完整替换
- 三条操作路径统一产出 `VaultWriteResult {ok:true, path}`，或异常时返回 `{ok:false, error}`

### 安全边界体现
图中两个关键安全点：
1. **预览必须在写入前**：`createWritePreview` 节点在 `vaultWriter` 节点之前，确保用户始终先看到预览再决策
2. **用户决策不可跳过**：`UserDecision` 是必经节点，rejected 分支直接终止，不会绕过确认执行写入

## 数据流描述

**输入：** Agent 生成的写回建议 `WriteProposal {action, targetPath, content, previousContent?, sources?}`

### 接入层 — 工具调用入口

1. 经由 `AgentRunner.run()` 在工具循环中收到模型的 `tool_calls`，产出 `ToolCallEnvelope {taskId, callId, tool:"propose_note_write", arguments}`
2. 经由 `ToolRegistry.execute(call)` 接收调用，按顺序校验：
   - `tools.get("propose_note_write")` 确认工具已注册
   - `validateToolArguments("propose_note_write", call.arguments)` 执行 JSON Schema 校验：
     - `action` 必须为 `create_note` / `append_to_current_note` / `update_note` 三者之一
     - `targetPath` 必须为非空字符串
     - `content` 必须为字符串
     - `previousContent` 为可选字符串（仅在 update_note 时由模型传入）

### 传输层 — 桥接到插件

3. `tool.scope === "plugin"` → 经由 `PluginToolBridge.requestPluginTool(call)` 桥接：
   - `pending.set(callId, resolve)` 创建挂起 Promise
   - `setTimeout(timeoutMs)` 设置超时回调（超时返回 `PLUGIN_TOOL_TIMEOUT`）
   - `sendToolCall(call)` 通过 WebSocket 发送 `tool_call` 事件
4. 插件端经由 `KnoMateClientController.receive()` 收到事件
5. 经由 `dispatchToolCall(event, state, hooks)` 检查 `hooks.executeTool` 存在性
6. 调用 `PluginToolExecutor.execute(call)`

### 业务层 — 生成写回预览

7. 在 `PluginToolExecutor.execute()` 内部组装 `WriteProposal`：
   - `action` ← `call.arguments.action`
   - `targetPath` ← `call.arguments.targetPath`
   - `content` ← `call.arguments.content`
   - `previousContent` ← `call.arguments.previousContent`（若存在）
   - `sources` ← `call.arguments.sources`（若存在）

8. 经由 `createWritePreview(proposal)` 生成完整预览 `WritePreview`：

**子步骤 8a：Diff 生成**
- 仅当 `proposal.action === "update_note"` 时调用 `createLineDiff(previousContent, content)`：
  - 若 `previousContent === nextContent`：每行标记为 `{type:"unchanged", content}`
  - 若不同：removed 行（从 previousContent 来）+ added 行（从 content 来），过滤空行
- 产出 `DiffLine[]`

**子步骤 8b：摘要生成**
- 调用 `createSummary(content)`：
  - `content.split(/\r?\n/)` 分割行
  - `map(line => line.trim()).filter(Boolean)` 去空行
  - `slice(0, 3)` 取前三行
  - `.join(" ")` 拼接为摘要字符串

**子步骤 8c：唯一标识生成**
- 调用 `createProposalId(proposal)`：
  - 种子 `"action:targetPath:content"`
  - `hash = (hash * 31 + charCode) >>> 0` 逐字符哈希
  - 返回 `"proposal_{hash.toString(16)}"`

9. 产出 `WritePreview {proposalId, action, operation, targetPath, content, summary, sources, diff}`

### 传输层 — 结果与预览回传

10. `PluginToolExecutor.execute()` 返回 `tool_result {ok:true, result:{preview}}`
11. `KnoMateClient` 通过 WebSocket `tool_result` 发回后端
12. 后端 `PluginToolBridge.resolveToolResult(result)` 匹配 `callId`，解决 Promise
13. `AgentRunner` 将 `ToolResultEnvelope` 回填 `messages`
14. 模型生成最终回答后，后端额外通过 WebSocket 发送 `write_preview {taskId, preview}` 事件

### 表现层 — 展示确认界面

15. 插件端 `KnoMateClientController.receive()` 接收 `write_preview` 事件：
    - `state.pendingWritePreview = preview` 存储预览
    - `reduceChatEvent(state, {event:"task_status", status:"waiting_write_confirm"})` 更新状态
16. 经由 `KnoMateView` 订阅状态变化，渲染写回确认 UI：
    - 操作类型标签（新建笔记 / 追加到当前笔记 / 更新笔记）
    - 目标文件路径（只读展示）
    - 内容摘要（前三行文本）
    - 若 `diff.length > 0`，展示行级 diff 对比（removed 红色 / added 绿色 / unchanged 灰色）
    - 来源引用列表（本地笔记路径 + 网络 URL）

### 业务层 — 用户决策

17. 用户点击"确认写入"或"取消"，经由 `KnoMateView` 调用 `sendWriteDecision({proposalId, accepted: boolean})`
18. `KnoMateClient` 将决策通过 WebSocket `write_decision` 事件发送

### 数据层 — 执行写入

19. 经由 `createVaultWriter(vault).write(decision)` 执行，先判断 `decision.accepted`：

**分支 A — 用户拒绝 (`accepted === false`)：**
- 直接返回 `{ok:false, error: createKnoMateError("WRITE_REJECTED", "用户拒绝写回")}`
- Vault 不发生任何文件修改

**分支 B — 新建笔记 (`action === "create_note"`)：**
- 调用 `vault.exists?(targetPath)` 检查目标路径是否已存在文件
  - 若存在：返回 `{ok:false, error: createKnoMateError("WRITE_FAILED", "Target note already exists: {path}")}`
  - 若不存在：调用 `vault.create(path, content)` 创建新文件

**分支 C — 追加当前笔记 (`action === "append_to_current_note"`)：**
- 调用 `vault.read(targetPath)` 读取原文件全部内容
- 调用 `vault.modify(targetPath, previousContent + "\n" + content)` 在原内容后追加新内容

**分支 D — 更新笔记 (`action === "update_note"`)：**
- 直接调用 `vault.modify(targetPath, content)` 用新内容完整替换

20. 所有分支在 try/catch 块内执行，Vault API 异常时返回 `{ok:false, error: createKnoMateError("VAULT_WRITE_FAILED", ...)}`

**输出：**
- 成功：`VaultWriteResult {ok:true, path}` — Vault 中文件已变更
- 失败：`VaultWriteResult {ok:false, error}` — Vault 未变更，含可展示的错误原因

### 关键约束

| 约束 | 实现函数 | 说明 |
|---|---|---|
| 写回前必须展示预览 | `createWritePreview()` | 后端只生成 suggestion，不能绕过预览 |
| 修改已有笔记必须 diff | `createLineDiff()` | 仅 `action === "update_note"` 时触发 |
| 新建笔记防覆盖 | `vault.exists?()` | `create_note` 前检查目标路径是否存在 |
| MVP 禁止删除 | `toolArgumentSchemas.propose_note_write` | action 枚举仅三种写操作 |
| 用户确认后才执行 | `vaultWriter.write()` | `accepted:false` 即返回 WRITE_REJECTED |
