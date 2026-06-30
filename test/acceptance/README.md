# KnoMate MVP 人工验收

更新日期：2026-06-30

在真实 Obsidian 开发 Vault 中验证：可安装、可连接、可检索、可对话、可写回。无 mock。

## 当前能力基线（全部已实现）

- 插件设置页、WebSocket 客户端、侧边栏聊天 UI。
- 插件自动拉起后端子进程（`BackendProcessManager` + `child_process.spawn`）。
- 本地 Markdown 关键词索引 + 语义向量索引（Ollama embedding）。
- 索引快照持久化（指纹比对跳过全量重建）+ Vault 事件增量触发（5s 防抖）。
- 插件工具执行：读当前笔记、按路径读笔记、关键词+向量联合搜索、写回预览。
- Provider 流式 `delta` 输出（Ollama + OpenAI-compatible）。
- 工具调用进度反馈（`searching_notes` / `web_searching` 状态）。
- 会话历史持久化与恢复（Obsidian plugin data）。
- 写回预览接受/拒绝 UI，接受后通过 Vault API 执行 create / append / update。
- 联网搜索默认关闭，启用后支持 Tavily。
- API key 脱敏（日志/错误/UI 均不暴露）。

## 前置条件

- Windows 桌面 + Obsidian 桌面版。
- Node.js `>=22.13.0`，npm `>=10.0.0`。
- Ollama 本地运行，已拉取聊天模型（如 `llama3.1`）和 embedding 模型（如 `nomic-embed-text`）。
- Tavily API key 仅联网搜索用例需要。

## 快速开始

```bash
npm install
npm test
npm run typecheck
npm run build
```

1. 创建 Obsidian 开发 Vault，将 `vault-fixture/` 复制到 Vault 根目录。
2. 将 `plugin/main.js`、`plugin/manifest.json` 复制到 `<vault>/.obsidian/plugins/knomate/`。
3. 配置环境变量并启动后端，或在插件设置中配置后让插件自动拉起。
4. 启用 KnoMate 插件，按 `manual-acceptance-steps.md` 执行。
5. 复制 `result-template.md` 记录结果。

## 结论规则

- `pass`：步骤完成，结果符合预期。
- `fail`：可执行但结果不符合预期。
- `blocked`：外部环境缺失。
- `not run`：本轮未执行。

raw API key 出现在控制台、日志、聊天、错误或截图中 = 验收失败。
