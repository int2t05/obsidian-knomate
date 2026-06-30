# KnoMate 产品需求

更新日期：2026-06-30

## 产品定位

KnoMate 是 Obsidian 内运行的本地优先个人知识库 Agent。MVP 目标是让用户在侧边栏输入知识任务，系统检索本地 Markdown 笔记，调用本地或用户配置的模型生成结果，并在用户确认后写回 Vault。

```mermaid
mindmap
  root((KnoMate MVP))
    本地优先
      Vault 只由插件访问
      联网搜索默认关闭
      API key 不进入日志和聊天
    知识任务
      检索当前笔记
      搜索本地笔记
      生成结构化回答
      生成写回建议
    用户控制
      侧边栏对话
      状态可见
      写回前确认
      拒绝不修改 Vault
```

## 用户与场景

```mermaid
journey
  title 个人知识任务旅程
  section 启动
    打开 Obsidian: 5: 用户
    打开 KnoMate 侧边栏: 4: 用户
    检查后端连接状态: 3: 系统
  section 检索
    重建本地索引: 4: 用户,系统
    输入知识补全任务: 5: 用户
    检索本地笔记片段: 4: 系统
  section 生成
    调用模型生成回答: 4: 系统
    展示来源和任务状态: 4: 系统
  section 沉淀
    展示写回预览: 5: 系统
    用户接受或拒绝: 5: 用户
    确认后写入 Vault: 5: 系统
```

目标用户是重度 Obsidian 用户：研究、写作、项目复盘、学习笔记管理者。他们需要 AI 帮助检索、归纳、补全和沉淀知识，但不接受后台自动改写 Vault。

## 功能范围

```mermaid
flowchart LR
    User[用户] --> Chat[侧边栏聊天]
    Chat --> Backend[本地后端 Agent]
    Backend --> Tools{工具}
    Tools --> Read[读取当前笔记]
    Tools --> Search[搜索本地索引]
    Tools --> Web[可选联网搜索]
    Tools --> Write[写回建议]
    Write --> Preview[写回预览]
    Preview --> Decision{用户确认}
    Decision -->|接受| Vault[写入 Vault]
    Decision -->|拒绝| NoWrite[不修改 Vault]
```

已纳入 MVP：

- Obsidian 侧边栏聊天入口，MarkdownRenderer 渲染助手消息。
- 插件设置页：后端地址、模型、联网搜索、索引、写回目录（API key 密码输入）。
- 插件到后端的 WebSocket 通信，错误与任务状态事件。
- 后端 AgentLoop、AgentRunner、Provider、ToolRegistry、SessionStore。
- 本地关键词倒排索引（停用词过滤 + IDF 加权）。
- 本地语义向量索引（OllamaEmbeddingProvider + VectorIndex）。
- 关键词与向量并行检索合并（searchCombinedIndex）。
- 插件工具：`read_current_note`、`search_notes`、`get_note_by_path`、`propose_note_write`。
- 后端工具：`web_search`，默认禁用，仅显式配置后可用。
- 写回预览、LCS diff、接受/拒绝、Vault API 写入。
- Provider 流式输出（Ollama + OpenAI-compatible），通过 delta 事件推送。
- 后端自动进程拉起（BackendProcessManager + child_process.spawn）。
- Vault 文件事件监听 + 防抖增量重建索引。
- 结构化错误码（20 种）。

不纳入 MVP：

- 删除笔记。
- 批量自动改写 Vault。
- 自动移动或重组用户目录。
- 多用户、云同步、移动端专门适配。
- 后台定时任务。
- 长期记忆和复杂项目管理。

## 成功标准

```mermaid
flowchart TD
    A[安装并构建插件] --> B{后端已启动且模型已配置}
    B -->|是| C[侧边栏发送任务]
    B -->|否| E[显示连接或模型配置错误]
    C --> D[Agent 返回回答]
    D --> F{是否有写回建议}
    F -->|是| G[展示预览与 diff]
    G --> H{用户接受}
    H -->|是| I[Vault 写入成功]
    H -->|否| J[Vault 不变]
    F -->|否| K[仅展示回答]
```

验收通过条件：

- `npm test`、`npm run typecheck`、`npm run build` 通过。
- 生产源码无 mock、fake、stub 或测试型运行依赖。
- 插件能连接配置的本地后端。
- 侧边栏能显示异步后端回复。
- 本地索引重建能读取真实 Markdown 文件。
- 写回只有用户点击接受后才通过 Obsidian Vault API 执行。
- 联网搜索默认关闭，未配置 API key 时不发起外部请求。

## 风险边界

```mermaid
quadrantChart
  title MVP 风险优先级
  x-axis 低影响 --> 高影响
  y-axis 低概率 --> 高概率
  quadrant-1 重点治理
  quadrant-2 立即阻断
  quadrant-3 记录观察
  quadrant-4 后续优化
  未确认写回: [0.85, 0.25]
  APIKey泄露: [0.9, 0.2]
  后端未启动: [0.65, 0.55]
  索引未持久化: [0.45, 0.7]
  语义向量未接入运行时: [0.4, 0.55]
```

当前产品承诺以真实可用的最小闭环为准：聊天、工具调用、关键词检索、写回确认可用；自动启动后端、持久化索引、语义向量运行时接入、流式输出和会话恢复属于后续方向。
