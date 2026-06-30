# KnoMate MVP 人工验收步骤

更新日期：2026-06-30

## 1. 自动化基线

```bash
npm install && npm test && npm run typecheck && npm run build
```

全部退出码为 0，无 TypeScript 错误，无失败测试。

## 2. 准备 Vault

1. Obsidian 打开新 Vault。
2. 复制 `test/acceptance/vault-fixture/` 全部内容到 Vault 根。
3. 确认 5 个 `.md` 文件存在。
4. 复制 `plugin/main.js`、`plugin/manifest.json` 到 `<vault>/.obsidian/plugins/knomate/`。
5. 启用 KnoMate 插件。

**通过：** 命令面板出现 `Open KnoMate chat`、`Rebuild KnoMate index`、`Show KnoMate index status`。

## 3. 配置并启动

1. 打开 KnoMate 设置页，配置 Ollama 模型名（如 `llama3.1`）、embedding 模型（如 `nomic-embed-text`）。
2. 确认联网搜索默认关闭。
3. 打开侧边栏（`Open KnoMate chat`）。

**后端自动拉起：** 插件通过 `BackendProcessManager` 自动 `spawn` 后端子进程，无需手动启动。若需手动启动：

```powershell
$env:OLLAMA_MODEL="llama3.1"
$env:OLLAMA_BASE_URL="http://localhost:11434"
node backend/dist/index.js
```

## 4. 用例执行

### AT-003 侧边栏
打开侧边栏 → 标题 `KnoMate`，输入框和发送按钮可见。

### AT-004 设置页
五组设置可编辑，API key 为 password 输入，保存后不泄露。

### AT-005 连接
发送 `请回复"连接测试通过"` → 收到回复或结构化错误。

### AT-006 索引重建 + 持久化
1. 执行 `Rebuild KnoMate index` → Notice 显示文件数 ≥5，片段 >0。
2. 重载插件 → 执行 `Show KnoMate index status` → 索引从快照恢复，无需全量重建。
3. 修改任一 fixture 文件 → 等待 5 秒 → 索引自动增量更新。

### AT-007 知识检索（流式 + 工具进度）
输入 `Summarize local notes about Plato cave and local-first AI. Cite local note paths.`
→ 回复逐字流式显示，引用 `Research/Plato Cave.md` 或 `Research/Local First AI.md`。
→ 工具调用时状态栏显示 `searching_notes`。

### AT-008 写回拒绝
输入 `Create a new note under KnoMate/Inbox summarizing Plato cave from local sources.`
→ 预览出现 → 点击拒绝 → Vault 无新文件。

### AT-009 写回接受
输入 `Append a concise summary to Projects/KnoMate MVP.md using local sources.`
→ 预览出现 → 点击接受 → 打开文件确认内容已追加。

### AT-010 防覆盖
触发 `create_note` 到 `Research/Plato Cave.md` → 原文件不变，UI 显示错误。

### AT-011 联网搜索关闭
确认设置中关闭 → 询问需要网络信息的问题 → 不发起外部请求。

### AT-012 可选 Tavily（需 API key）
启用联网搜索，配置 key，重启后端 → 询问联网问题 → 回复含真实 URL，key 不泄露。

### AT-013 会话恢复
发送几条消息 → 重载插件 → 侧边栏恢复历史记录，顺序正确。

## 5. 安全检查

逐项确认：
- 控制台无 raw API key。
- 后端日志无 API key。
- 聊天消息和错误提示无 API key。
- 未确认写回时 Vault 未被修改。
- 联网搜索关闭时无外部请求。

任一泄露 = 验收失败。

## 6. 结果记录

复制 `result-template.md`，按实际执行结果填写。
