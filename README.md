# KnoMate

**Obsidian 本地优先知识库 Agent** — 侧边栏对话中检索、补全、整理和沉淀笔记。

```
Vault → 本地索引 → Agent 推理 → 侧边栏对话 → 用户确认 → 写回
```

绝不自动修改笔记。每次写回需用户亲自确认。

## 功能

| 能力 | 说明 |
|---|---|
| 双索引检索 | 关键词倒排索引 + 向量语义索引，并行搜索合并去重 |
| 侧边栏对话 | ItemView + MarkdownRenderer，流式输出，多会话管理 |
| 多 Provider | Ollama / OpenAI 兼容，LLM 和 Embedding 独立可选 |
| 写回确认 | 预览 + LCS diff，接受后写入，拒绝则 Vault 不变 |
| 五件工具 | read_current_note / search_notes / get_note_by_path / web_search / propose_note_write |
| 索引自动更新 | Vault 文件事件 5 秒防抖，指纹比对跳过全量重建 |
| 会话持久化 | 聊天记录保存至 Obsidian plugin data，重启恢复 |
| 流式输出 | Ollama / OpenAI 均支持 stream，工具调用进度实时反馈 |
| 安全边界 | API key 密码输入，不进入日志，联网搜索默认关闭 |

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

将 `plugin/` 下的 `main.js`、`manifest.json`、`styles.css`、`backend/` 复制到 `<vault>/.obsidian/plugins/knomate/`，在 Obsidian 设置中启用。

### 配置

Obsidian → 设置 → KnoMate：

1. **聊天模型** — 选择 Ollama 或 OpenAI 兼容，填写模型名称
2. **向量模型** — 选择 Embedding Provider，填写模型名称
3. 保存，后端自动启动，状态指示灯变绿即就绪

## 架构

```
obsidian-knomate/
├── plugin/          # Obsidian 插件（esbuild）
│   └── src/
│       ├── views/       # 侧边栏 ItemView
│       ├── settings/    # 设置页
│       ├── ws/          # WebSocket 客户端
│       ├── chat/        # 会话管理 + 聊天状态
│       ├── indexing/    # 关键词索引 + 向量索引 + 编排
│       ├── tools/       # 插件工具执行层
│       ├── writeback/   # 写回预览 + Vault 写入
│       └── backend/     # 子进程管理
├── backend/         # Node.js Agent 后端（tsup）
│   └── src/
│       ├── server/      # WebSocket 服务 + 消息路由 + HTTP /health
│       ├── agent/       # AgentLoop + AgentRunner
│       ├── providers/   # Ollama + OpenAI Provider（流式）
│       └── tools/       # ToolRegistry + PluginToolBridge + WebSearch
├── shared/          # 跨包协议（事件、schema、错误码、常量）
├── docs/            # PRD / TECH / API / FLOW / TODO
└── test/            # 自动化测试
```

## 开发

```bash
npm install
npm run typecheck
npm test
npm run build
```

## 方向

- **可靠运行** — 日志持久化、崩溃自动重启、多进程保护
- **知识索引** — 增量单文件更新、ANN 大规模检索、并发控制
- **Agent 能力** — 多工具规划、来源质量评分、结构化研究报告
- **验收体系** — 端到端自动化测试、安全回归清单

## License

MIT
