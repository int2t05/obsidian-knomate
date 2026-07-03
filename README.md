# KnoMate

**Obsidian 本地优先知识库 Agent** — 在侧边栏对话中检索、补全、整理和沉淀你的笔记。

[![TypeScript](https://img.shields.io/badge/TypeScript-6.0-blue)](https://www.typescriptlang.org/)
[![Node.js](https://img.shields.io/badge/Node.js-%3E%3D22.13-green)](https://nodejs.org/)
[![Obsidian](https://img.shields.io/badge/Obsidian-%3E%3D1.5.0-7c3aed)](https://obsidian.md/)
[![License](https://img.shields.io/badge/License-MIT-yellow)](LICENSE)
![Tests](https://img.shields.io/badge/tests-90%20passed-brightgreen)

---

## 核心理念

KnoMate 运行在你的本地机器上，**绝不自动修改你的笔记**。每次写回都需要你亲自确认。

```
Vault（你的笔记）→ 本地索引 → Agent 推理 → 侧边栏对话 → 你确认 → 写回
```

## 功能

### 已有能力

| 能力 | 说明 |
|---|---|
| 🔍 双索引检索 | 关键词倒排索引 + 向量语义索引，并行搜索合并 |
| 💬 侧边栏对话 | ItemView + MarkdownRenderer，流式输出 AI 回答 |
| 🤖 多 Provider | Ollama（本地）+ OpenAI 兼容 API，LLM 和 Embedding 独立可选 |
| ✍️ 写回确认 | 生成预览、LCS diff，接受后写入 Vault，拒绝则无修改 |
| 📝 四件工具 | `read_current_note` / `search_notes` / `get_note_by_path` / `propose_note_write` |
| 🔄 索引自动更新 | Vault 文件事件监听 + 5 秒防抖增量重建，指纹比对跳过全量 |
| 💾 会话持久化 | 聊天记录自动保存到 Obsidian plugin data，重启恢复 |
| ⚡ 流式输出 | Ollama / OpenAI 均支持 `stream: true`，工具调用进度实时反馈 |
| 🔒 安全边界 | API key 密码输入、不进入日志、联网搜索默认关闭、全量 Vault 不发送 |

### 后续方向

- **可靠运行** — 日志持久化、崩溃自动重启、多进程保护
- **知识索引** — 增量单文件更新、ANN 大规模检索、并发控制
- **Agent 能力** — 多工具规划、来源质量评分、结构化研究报告
- **验收体系** — 端到端自动化测试、安全回归清单

## 快速开始

### 环境要求

- [Node.js](https://nodejs.org/) ≥ 22.13
- [Obsidian](https://obsidian.md/) ≥ 1.5.0（桌面版）
- [Ollama](https://ollama.com/)（本地模型）或 OpenAI 兼容 API

### 安装

```bash
git clone https://github.com/int2t05/obsidian-knomate.git
cd obsidian-knomate
npm install
npm run build
```

### 加载插件

将 `plugin/` 目录下的 `main.js`、`manifest.json`、`styles.css`、`backend/`、`node_modules/ws/` 复制到你的 Obsidian vault 的 `.obsidian/plugins/knomate/` 下，然后在 Obsidian 设置中启用。

### 配置模型

打开 Obsidian → 设置 → KnoMate：

1. **聊天模型** — 选择 Ollama 或 OpenAI 兼容，填写模型名称
2. **向量模型** — 选择 Embedding Provider，填写模型名称
3. **保存设置**，后端自动启动，状态指示灯变绿即就绪

## 项目结构

```
obsidian-knomate/
├── plugin/          # Obsidian 插件（esbuild 构建）
│   └── src/
│       ├── views/       # 侧边栏 ItemView
│       ├── settings/    # 设置页 + 设置模型
│       ├── ws/          # WebSocket 客户端
│       ├── indexing/    # 关键词索引 + 向量索引 + 编排
│       ├── tools/       # 插件工具执行层
│       ├── writeback/   # 写回预览 + Vault 写入
│       └── backend/     # 子进程管理
├── backend/         # Node.js Agent 后端（tsup 构建）
│   └── src/
│       ├── server/      # WebSocket 服务 + 消息路由
│       ├── agent/       # AgentLoop + AgentRunner + SessionStore
│       ├── providers/   # OllamaProvider + OpenAICompatibleProvider
│       └── tools/       # ToolRegistry + webSearch + pluginBridge
├── shared/          # 跨包协议（事件类型、工具 schema、错误码、常量）
├── docs/            # PRD / TECH / API / FLOW / TODO
└── test/            # 集成测试（26 文件 90 测试）
```

## 开发

```bash
npm install          # 安装依赖
npm run typecheck    # 类型检查
npm test             # 运行测试
npm run build        # 构建全部 workspace
```

## License

MIT © KnoMate
