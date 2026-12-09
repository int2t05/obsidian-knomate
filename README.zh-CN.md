[English](README.md) | 简体中文

# KnoMate

**Obsidian 本地优先知识库 Agent** — 侧边栏对话中检索、补全、整理和沉淀笔记。

```
Vault → 双索引检索 → Agent 工具调用 → 流式对话 → 用户确认 → 写回
```

绝不自动修改笔记，每次写回需亲自确认。全部本地运行，API key 不进入日志。

## 核心设计

```mermaid
flowchart TB
    subgraph Plugin[Obsidian 插件]
        View[侧边栏聊天]
        KW[关键词倒排索引<br/>CJK bigram + IDF]
        Vec[向量语义索引<br/>cosine 相似度]
        Tools[工具执行器]
        Writer[VaultWriter]
    end

    subgraph Backend[本地后端]
        Loop[AgentLoop<br/>系统提示词注入]
        Runner[AgentRunner<br/>工具循环 ≤8 轮]
        Registry[ToolRegistry<br/>JSON Schema 校验]
        Provider[Ollama / OpenAI<br/>SSE+NDJSON 流式]
    end

    View <-->|WebSocket| Loop
    Loop --> Runner
    Runner --> Registry
    Runner --> Provider
    Registry -->|插件工具| Tools
    Registry -->|后端工具| Provider
    Tools --> KW
    Tools --> Vec
    Tools --> Writer
    Writer -->|Obsidian Vault API| Vault[(Vault)]
```

## 索引算法

### 解析 → 切分

Markdown 原文经 `MarkdownParser` 三阶段处理：

```
frontmatter 提取 → title, tags
标题收集        → [{ level, text, line }]
按 ## 标题切分  → chunkId = "{path}#{line}", max 1200 字符
```

### 关键词倒排索引

| 步骤 | 算法 |
|---|---|
| Tokenize | `[\p{L}\p{N}]+` 正则提取，全小写，中文 **bigram 展开**（`"洞穴比喻"` → `["洞穴","穴比","比喻"]`） |
| 过滤 | 英文停用词 80+ + 中文停用词 40+ + 纯数字 + 单字符英文 |
| 索引 | token → `Set<chunkId>` 倒排表，同时记录 `docFrequency` |
| 检索 | 查询 tokenize → 倒排查找 → **IDF 加权累加**（`log(1 + N/df)`） → 排序 |
| 摘要 | 查询词最密集的 160 字符窗口作为 snippet |

### 向量语义索引

| 步骤 | 算法 |
|---|---|
| Embedding | Ollama `/api/embeddings`（默认 nomic-embed-text, 768d）或 OpenAI `/embeddings`（默认 1536d） |
| 索引 | 每个 chunk 的 `"{title} {content}"` → 向量，存入内存数组 |
| 检索 | 查询向量 × 全量 chunk 向量 → **cosine 相似度**（`dot(a,b) / (‖a‖·‖b‖)`） → 排序 |

### 合并检索

关键词和向量 **并行** 检索 → 按 `"{path}#{heading}"` 去重 → 同 source 累加分数 → topK 返回。`sourceType` 标记命中来源：`keyword` / `vector` / `keyword+vector`。

### 增量策略

启动时计算全 Vault 文件 `{path}:{mtime}` 的**指纹哈希**，与上次快照比对——匹配且 `lastBuiltAt` 非空则跳过重建。运行时监听 Vault 文件事件，**5 秒防抖**触发全量重建并更新快照。快照持久化至 Obsidian plugin data。

## Agent 工具调用

```mermaid
sequenceDiagram
    User->>Backend: user_message
  
    Backend->>Runner: run(messages, tools)
    Runner->>Provider: chat
  
    loop 工具循环最多8轮
        Provider-->>Runner: tool_calls
        Runner->>Registry: execute → JSON Schema 校验
        Registry-->>Runner: 结果
        Runner->>Runner: 写入历史<br/>{role:"assistant",tool_calls}
        Runner->>Runner: 写入历史<br/>{role:"tool",tool_call_id}
        Runner->>Provider: 带结果继续
    end
  
    Provider-->>Runner: final
    Runner-->>UI: delta 流式推送修复
```

五件工具，`search_notes` / `read_current_note` / `get_note_by_path` 在插件侧执行（需 WebSocket 往返），`web_search` 在后端本地执行，`propose_note_write` 生成写回预览——**不直接写 Vault**。

## 安全模型

```
后端提出写回建议 → write_preview → 插件展示预览 + diff → 用户确认 → VaultWriter 写入
                                                                → 用户拒绝 → Vault 不变
```

- 后端 **不直接访问 Vault**，所有读写通过插件 → Obsidian Vault API
- API key **密码字段输入**，`redactSettingsForLog()` 脱敏后写日志
- 联网搜索 **默认关闭**，未配置时返回 `WEB_SEARCH_DISABLED`
- 全量 Vault **不发送**给模型或外部服务，仅传检索到的标题、路径和片段

## 项目结构

```
obsidian-knomate/
├── plugin/          # Obsidian 插件（esbuild）
│   └── src/
│       ├── indexing/    # MarkdownParser → KeywordIndex + VectorIndex → searchCombinedIndex
│       ├── views/       # 侧边栏 ItemView，MarkdownRenderer 渲染，多会话标签
│       ├── tools/       # read_current_note / search_notes / get_note_by_path / propose_note_write
│       ├── writeback/   # LCS diff 预览 + VaultWriter 确认写入
│       ├── chat/        # 聊天状态 reduce + 会话管理 + 持久化存储
│       ├── ws/          # WebSocket 客户端，事件分发
│       ├── settings/    # LLM/Embedding Provider 独立选择，API key 密码输入
│       └── backend/     # 子进程 spawn + HTTP /health 轮询 + SIGTERM/SIGKILL 停止
├── backend/         # Node.js Agent 后端（tsup 自包含 bundle）
│   └── src/
│       ├── agent/       # AgentLoop（系统提示词注入）+ AgentRunner（工具循环 ≤8 轮）
│       ├── providers/   # OllamaProvider + OpenAICompatibleProvider（SSE+NDJSON 双格式流式）
│       ├── tools/       # ToolRegistry + PluginToolBridge + TavilyWebSearchProvider
│       └── server/      # WebSocket 服务 + 消息路由 + HTTP /health 端点
├── shared/          # 跨包协议：事件类型、工具 JSON Schema（Ajv 校验）、20 种错误码、常量
├── docs/            # PRD / TECH / API / FLOW / TODO
└── test/            # 26 文件 92 测试，无 mock
```

## 快速开始

### 环境

- Node.js LTS
- Obsidian 桌面版
- Ollama（本地模型）或 OpenAI 兼容 API

### 安装

```bash
git clone https://github.com/int2t05/obsidian-knomate.git
cd obsidian-knomate
npm install
npm run build
```

将 `plugin/` 下的 `main.js`、`manifest.json`、`styles.css`、`backend/` 复制到 `<vault>/.obsidian/plugins/knomate/`，启用。

### 配置

Obsidian → 设置 → KnoMate：

1. **聊天模型** — Ollama 或 OpenAI 兼容，填写模型名称
2. **向量模型** — 独立选择 Embedding Provider
3. 保存，后端自动启动，指示灯变绿即就绪

## 开发

```bash
npm install
npm run typecheck
npm test
npm run build
```

## 方向

- **索引** — 增量单文件更新、ANN 近似检索、向量构建并发控制
- **Agent** — 多工具规划与编排、来源质量评分、结构化研究报告
- **可靠运行** — 日志持久化、崩溃自动重启、多进程保护
- **验收** — 端到端自动化测试、安全回归清单

## License

MIT
