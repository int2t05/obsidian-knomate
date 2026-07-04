# KnoMate 产品需求

## 产品定位

KnoMate 是 Obsidian 内运行的本地优先个人知识库 Agent。用户在侧边栏发起知识任务，系统检索本地 Markdown 笔记后调用本地或用户配置的模型生成结果，写回需经用户确认。

```mermaid
mindmap
  root((KnoMate))
    本地优先
      Vault 仅由插件访问
      联网搜索默认关闭
      API key 不进入日志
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

目标用户为重度 Obsidian 使用者——研究、写作、项目复盘、学习笔记管理。他们需要 AI 辅助检索、归纳、补全和沉淀知识，但拒绝后台自动改写 Vault。

```mermaid
journey
  title 知识任务旅程
  section 启动
    打开 Obsidian: 5: 用户
    打开 KnoMate 侧边栏: 4: 用户
    后端连接就绪: 3: 系统
  section 检索
    重建本地索引: 4: 用户
    输入知识任务: 5: 用户
    关键词+向量联合检索: 4: 系统
  section 生成
    调用模型生成回答: 4: 系统
    流式输出+工具进度: 4: 系统
  section 沉淀
    展示写回预览: 5: 系统
    用户确认: 5: 用户
    写入 Vault: 5: 系统
```

## 功能范围

```mermaid
flowchart LR
    User[用户] --> Chat[侧边栏聊天]
    Chat --> Backend[本地后端 Agent]
    Backend --> Tools{工具}
    Tools --> Read[read_current_note]
    Tools --> Search[search_notes]
    Tools --> Web[web_search]
    Tools --> Write[propose_note_write]
    Write --> Preview[写回预览]
    Preview --> Decision{用户确认}
    Decision -->|接受| Vault[写入 Vault]
    Decision -->|拒绝| NoWrite[不修改]
```

**已纳入：**

- 侧边栏聊天入口，MarkdownRenderer 渲染消息；多会话管理（标签页切换、新建、删除）。
- 设置页：聊天/向量 Provider 独立可选（Ollama / OpenAI 兼容），API key 密码输入。
- 插件与后端 WebSocket 通信，HTTP 健康检查自动拉起后端子进程。
- AgentLoop、AgentRunner、Provider、ToolRegistry 完成工具调用循环。
- 关键词倒排索引 + 语义向量索引，并行检索合并去重。
- 索引快照持久化（指纹比对跳过全量重建），Vault 文件事件 5 秒防抖增量重建。
- 插件工具：`read_current_note`、`search_notes`、`get_note_by_path`、`propose_note_write`。
- 后端工具：`web_search`，默认禁用。
- 写回预览、LCS diff、接受/拒绝、Vault API 写入。
- Provider 流式输出（Ollama + OpenAI-compatible），工具调用进度实时反馈。
- 多轮对话上下文（可配置轮数），会话持久化至 Obsidian plugin data。
- 系统提示词定义 Agent 角色与行为约束。

**不纳入：**

- 删除笔记、批量自动改写、移动或重组目录。
- 多用户、云同步、移动端适配。
- 后台定时任务、长期记忆、复杂项目管理。

## 成功标准

```mermaid
flowchart TD
    A[安装并构建插件] --> B{后端已启动且模型已配置}
    B -->|是| C[侧边栏发送任务]
    B -->|否| E[显示连接或模型配置错误]
    C --> D[Agent 返回回答]
    D --> F{是否有写回建议}
    F -->|是| G[展示预览与 diff]
    G --> H{用户确认}
    H -->|是| I[Vault 写入成功]
    H -->|否| J[Vault 不变]
    F -->|否| K[仅展示回答]
```

验收条件：

- `npm test`、`npm run typecheck`、`npm run build` 全部通过。
- 生产源码无 mock、fake、stub。
- 插件连接本地后端，侧边栏展示异步回复。
- 本地索引可读取真实 Markdown 文件完成重建。
- 写回仅在用户点击接受后通过 Obsidian Vault API 执行。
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
