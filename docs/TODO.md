# KnoMate 当前不足与后续方向

更新日期：2026-06-30

## 当前不足

```mermaid
flowchart TD
    A[KnoMate MVP 已具备真实闭环] --> B[后端进程已可自动拉起]
    A --> C[增量索引 Vault 事件已监听]
    A --> D[语义向量运行时已接入]
    A --> E[Provider 流式输出已实现]
    A --> F[会话历史已持久化]
    A --> G[索引快照持久化仍有待完善]
    A --> H[Obsidian 环境端到端验收仍需人工执行]
```

### 后端进程生命周期

- [x] 插件可通过 `BackendProcessManager` 自动拉起后端子进程（`child_process.spawn`）。
- [x] 插件卸载时通过 `runtime.close()` 停止后端进程（`SIGTERM`）。
- [x] 健康检查（HTTP `fetch` 探测后端端口）已接入启动判断。
- [ ] 后续可补齐：日志路径写入文件、重复进程保护、崩溃自动重启。

### 索引持久化与增量更新

- [x] 插件 `onload` 自动运行全量索引重建（`rebuildIndex`）。
- [x] Vault `create`、`modify`、`delete`、`rename` 事件已注册，5 秒防抖后自动重建索引。
- [x] 语义向量索引（`VectorIndex` + `OllamaEmbeddingProvider`）已与关键词索引同步重建。
- [ ] 索引快照持久化（避免每次启动全量重建索引）。

### 语义向量运行时接入

- [x] `OllamaEmbeddingProvider` 在配置 `ollama.embeddingModel` 后自动创建。
- [x] `VectorIndex` 已接入 `searchCombinedIndex`，与关键词结果并行搜索后合并。
- [x] 索引重建时关键词与向量索引同步填充。
- [ ] 后续可加入：向量构建并发上限控制、大 Vault 分片、ANN 索引替换全量扫描。

### 流式输出

- [x] `ProviderRequest.onDelta` 回调已加入 Provider 接口。
- [x] `OllamaProvider` 和 `OpenAICompatibleProvider` 均支持 `stream: true` 流式响应读取。
- [x] 流式路径：Provider → AgentRunner → AgentLoop → WebSocket `delta` 事件 → 插件 UI。
- [ ] 当前工具调用场景（`tool_calls` 响应）不流式输出，仅最终文本流式。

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
      索引快照持久化
      增量单文件更新
      ANN 大规模检索
      向量构建并发控制
    Agent 能力
      工具调用流式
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
| ~~P0~~ | ~~索引持久化与增量更新~~ | ✅ 基础已完成 |
| ~~P1~~ | ~~真实 embedding 运行时接入~~ | ✅ 已完成 |
| ~~P1~~ | ~~Provider 流式输出~~ | ✅ 已完成 |
| ~~P1~~ | ~~会话历史持久化~~ | ✅ 已完成 |
| P1 | 索引快照持久化（避免每次全量重建） | 🔲 待实现 |
| P2 | 写回预览体验增强 | 🔲 待实现 |
| P2 | Obsidian 端到端验收自动化 | 🔲 待实现 |

## 当前不做

- 不做后端直接读取或写入 Vault。
- 不做未经确认的自动写回。
- 不做删除笔记、批量迁移、后台定时改写。
- 不做旧版本兼容层。
- 不做运行时 mock、fake、stub 或固定假数据响应。
