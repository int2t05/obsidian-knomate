# KnoMate 当前不足与后续方向

更新日期：2026-06-30

## 当前不足

```mermaid
flowchart TD
    A[KnoMate MVP 已具备真实闭环] --> B[后端进程已可自动拉起]
    A --> C[索引快照已持久化]
    A --> D[语义向量运行时已接入]
    A --> E[Provider 流式输出已实现]
    A --> F[工具调用进度已反馈]
    A --> G[会话历史已持久化]
    A --> H[架构已消除硬编码与重复]
    A --> I[Obsidian 环境端到端验收仍需人工执行]
```

### 架构清理

- [x] 移除所有硬编码魔法值：端口、URL、路径、超时、嵌入维度等统一从 `shared/src/constants.ts` 引用。
- [x] 消除跨包工具函数重复：`isRecord`、`joinUrl`、`normalizeArguments`、`extractErrorMessage` 统一到 `shared/src/utils.ts`。
- [x] 删除死代码：`IndexStore.ts`（从未被导入）、`settingGroups.ts`（未被 KnoMateSettingTab 使用）。
- [x] 拆分 `KnoMateRuntime` God Object：提取 `IndexOrchestrator`（索引编排）和 `VaultService`（Vault 文件服务）。
- [x] 拆分 WebSocket 消息处理器：每种事件类型独立 handler，路由函数由 switch 分发。
- [x] 统一聊天状态：`KnoMateClient` 为唯一真相源，`KnoMateViewModel` 通过 getter 委托读取。

### 后端进程生命周期

- [x] 插件可通过 `BackendProcessManager` 自动拉起后端子进程（`child_process.spawn`）。
- [x] 插件卸载时通过 `runtime.close()` 停止后端进程（`SIGTERM`）。
- [x] 健康检查（HTTP `fetch` 探测后端端口）已接入启动判断。
- [ ] 后续可补齐：日志路径写入文件、重复进程保护、崩溃自动重启。

### 索引快照持久化

- [x] `computeFingerprint` 根据全部 md 文件路径 + mtime 计算哈希。
- [x] 重建索引后通过 `getIndexSnapshot()` 返回快照。
- [x] `onunload` 和 `saveSettings` 时保存快照到 plugin data（`knomate-index-snapshot`）。
- [x] 下次启动时比对指纹，一致则跳过全量重建。
- [x] Vault 文件事件（create/modify/delete/rename）5 秒防抖触发重建并更新快照。

### 语义向量运行时接入

- [x] `OllamaEmbeddingProvider` 在配置 `ollama.embeddingModel` 后自动创建。
- [x] `VectorIndex` 已接入 `searchCombinedIndex`，与关键词结果并行搜索后合并。
- [x] 索引重建时关键词与向量索引同步填充。
- [ ] 后续可加入：向量构建并发上限控制、大 Vault 分片、ANN 索引替换全量扫描。

### 流式输出

- [x] `ProviderRequest.onDelta` 回调已加入 Provider 接口，支持流式文本推送。
- [x] `OllamaProvider` 和 `OpenAICompatibleProvider` 均支持 `stream: true` 流式响应读取。
- [x] 流式路径：Provider → AgentRunner → AgentLoop → WebSocket `delta` 事件 → 插件 UI。
- [x] 工具调用时通过 `onToolCall` 回调发送 `task_status`（`searching_notes` / `web_searching`），用户可看到 Agent 当前操作。

### 会话恢复

- [x] 后端 `SessionStore` 已参与 `AgentLoop` 多轮对话上下文拼接。
- [x] 插件侧会话已持久化：通过 `createPersistentMessageHistoryStore` 写入 Obsidian plugin data。
- [x] 插件重启后从 data 恢复上一次聊天记录（`initialMessages`）。
- [x] 每次 chatState 变化自动保存到 `knomate-sessions` key。

### 写回体验

- [x] 写回预览、接受/拒绝、LCS diff、Vault API 写入已完整可用。
- [ ] 后续可优化 diff 高亮展示、来源摘要卡片、失败重试和长内容折叠。
- 不应加入未确认自动写回、批量改写或删除笔记能力。

## 后续方向

```mermaid
mindmap
  root((后续路线))
    可靠运行
      日志持久化
      崩溃自动重启
      重复进程保护
    知识索引
      增量单文件更新
      ANN 大规模检索
      向量构建并发控制
    Agent 能力
      多工具规划
      来源质量评分
      结构化研究报告
    验收质量
      Obsidian 手工验收
      端到端自动化探索
      安全回归清单
```

## 优先级

| 优先级 | 事项 | 状态 |
|---|---|---|
| ~~P0~~ | ~~后端自动进程生命周期~~ | ✅ 已完成 |
| ~~P0~~ | ~~索引持久化与增量更新~~ | ✅ 已完成 |
| ~~P1~~ | ~~真实 embedding 运行时接入~~ | ✅ 已完成 |
| ~~P1~~ | ~~Provider 流式输出~~ | ✅ 已完成 |
| ~~P1~~ | ~~会话历史持久化~~ | ✅ 已完成 |
| ~~P1~~ | ~~索引快照持久化~~ | ✅ 已完成 |
| ~~P1~~ | ~~工具调用进度反馈~~ | ✅ 已完成 |
| ~~P1~~ | ~~架构清理（消除硬编码、重复、死代码、God Object）~~ | ✅ 已完成 |
| P2 | 写回预览体验增强 | 🔲 待实现 |
| P2 | Obsidian 端到端验收自动化 | 🔲 待实现 |

## 当前不做

- 不做后端直接读取或写入 Vault。
- 不做未经确认的自动写回。
- 不做删除笔记、批量迁移、后台定时改写。
- 不做旧版本兼容层。
- 不做运行时 mock、fake、stub 或固定假数据响应。
