# KnoMate MVP 人工验收步骤

更新日期：2026-06-30

## 1. 目标

验证当前系统在真实 Obsidian 开发 Vault 中可用，并确认以下要求：

- 无运行时 mock、fake、stub 行为。
- 插件能够连接本地后端。
- 用户能在侧边栏发起任务并看到后端回复。
- 本地 fixture 笔记能被索引和检索。
- 写回必须先展示预览，接受后才修改 Vault。
- 联网搜索默认关闭，API key 不泄露。

## 2. 自动化基线

在仓库根目录执行：

```bash
npm install
npm test
npm run typecheck
npm run build
```

通过标准：

- 三条命令全部退出码为 0。
- 无 TypeScript 编译错误。
- 无失败测试。
- 构建产物包含 `backend/dist/index.js` 和 `plugin/main.js`。

## 3. 准备 Obsidian 验收 Vault

1. 创建新目录，例如：

   ```text
   C:\Users\86135\Desktop\KnoMate Acceptance Vault
   ```

2. 用 Obsidian 打开该目录。

3. 将以下目录内容复制到 Vault 根目录：

   ```text
   test/acceptance/vault-fixture/
   ```

4. 确认 Vault 中存在：

   ```text
   Daily/2026-06-29.md
   Projects/KnoMate MVP.md
   Research/Local First AI.md
   Research/Plato Cave.md
   Sources/Web Search Notes.md
   ```

5. 打开 `Daily/2026-06-29.md` 作为当前活动笔记。

## 4. 安装插件

1. 确保已经执行：

   ```bash
   npm run build
   ```

2. 创建插件目录：

   ```text
   <vault>/.obsidian/plugins/knomate/
   ```

3. 复制以下文件：

   ```text
   plugin/manifest.json -> <vault>/.obsidian/plugins/knomate/manifest.json
   plugin/main.js       -> <vault>/.obsidian/plugins/knomate/main.js
   ```

   如果仓库中存在 `plugin/styles.css`，同时复制到目标插件目录；如果不存在，本轮记录为“无样式文件”，不阻塞功能验收。

4. 在 Obsidian 设置中启用社区插件并启用 `KnoMate`。

通过标准：

- 插件启用无启动异常。
- 命令面板能看到：
  - `Open KnoMate chat`
  - `Rebuild KnoMate index`
  - `Show KnoMate index status`

## 5. 启动本地后端

当前插件会连接配置的本地后端，但不会自动拉起后端进程。人工验收需手动启动：

```powershell
$env:OLLAMA_MODEL="llama3.1"
$env:OLLAMA_BASE_URL="http://localhost:11434"
$env:WEB_SEARCH_ENABLED="false"
node backend/dist/index.js
```

通过标准：

- 后端进程持续运行。
- 没有模型配置缺失错误。
- 端口为默认 `48765`，或与插件设置保持一致。

## 6. 用例执行

### AT-001 构建产物

步骤：

1. 执行 `npm run build`。
2. 检查 `backend/dist/index.js`。
3. 检查 `plugin/main.js`。

通过标准：

- 构建成功。
- 后端和插件产物存在。

### AT-002 插件加载

步骤：

1. 启用 KnoMate 插件。
2. 打开 Obsidian 开发者控制台。
3. 打开命令面板搜索 `KnoMate`。

通过标准：

- 无启动异常。
- 命令面板出现三条 KnoMate 命令。
- 控制台不出现 raw API key。

### AT-003 侧边栏 UI

步骤：

1. 执行命令 `Open KnoMate chat`。
2. 检查右侧面板。

通过标准：

- 标题为 `KnoMate`。
- 能看到状态文本。
- 能看到输入框和发送按钮。
- 文本不重叠，按钮可点击。

### AT-004 设置页

步骤：

1. 打开 Obsidian 设置。
2. 打开 KnoMate 设置页。
3. 检查后端、模型、联网搜索、索引、写回五组设置。
4. 输入并保存：

   ```text
   后端 host: 127.0.0.1
   后端 port: 48765
   Ollama 地址: http://localhost:11434
   Ollama 模型: llama3.1
   联网搜索: 关闭
   默认写回目录: KnoMate/Inbox
   ```

通过标准：

- 设置项可编辑。
- Web 搜索默认关闭。
- API key 输入框为 password 类型。
- 保存后插件重新连接后端。

### AT-005 后端连接

步骤：

1. 确保后端已按第 5 节启动。
2. 打开 KnoMate 侧边栏。
3. 等待连接状态变化。
4. 发送：

   ```text
   请回复“连接测试通过”。
   ```

通过标准：

- UI 不抛异常。
- 任务进入 `calling_model` 或最终 `completed`。
- 后端能收到用户消息。
- 若模型不可用，UI 显示结构化错误而不是静默失败。

### AT-006 本地索引重建

步骤：

1. 执行命令 `Rebuild KnoMate index`。
2. 等待 Notice。
3. 执行命令 `Show KnoMate index status`。

通过标准：

- Notice 显示文件数量至少为 5。
- 片段数量大于 0。
- 控制台无 Vault 读取异常。

### AT-007 本地知识检索对话

步骤：

1. 确保已执行 AT-006。
2. 在侧边栏输入：

   ```text
   Summarize the local notes about Plato cave and local-first AI. Cite local note paths.
   ```

通过标准：

- 回复提到 `Research/Plato Cave.md` 或 `Research/Local First AI.md`。
- 回复不虚构 Web URL。
- 联网搜索关闭时不调用 Tavily。

### AT-008 写回预览拒绝

步骤：

1. 输入：

   ```text
   Create a new note under KnoMate/Inbox summarizing Plato cave and local-first AI from local sources.
   ```

2. 等待写回预览出现。
3. 点击“拒绝”。
4. 检查 Vault 是否出现新文件。

通过标准：

- 预览显示目标路径、摘要和操作。
- 拒绝后不创建新文件。
- UI 状态进入 `cancelled` 或显示清晰拒绝结果。

### AT-009 写回预览接受

步骤：

1. 输入：

   ```text
   Append a concise acceptance summary to Projects/KnoMate MVP.md using local sources.
   ```

2. 等待写回预览出现。
3. 点击“接受”。
4. 打开 `Projects/KnoMate MVP.md`。

通过标准：

- 文件只在点击“接受”后变化。
- 新增内容追加在原文后。
- UI 状态进入 `completed`。

### AT-010 新建笔记防覆盖

步骤：

1. 触发一个 `create_note` 写回，目标路径设置为：

   ```text
   Research/Plato Cave.md
   ```

2. 点击接受。

通过标准：

- 原文件不被覆盖。
- UI 显示写回失败或明确错误。
- 错误不包含 API key。

### AT-011 联网搜索默认关闭

步骤：

1. 确认设置页中联网搜索关闭。
2. 输入：

   ```text
   What changed in Obsidian plugin APIs this week? Use web sources if available.
   ```

通过标准：

- 不发起 Tavily 请求。
- 回复说明当前只使用本地知识，或显示 `WEB_SEARCH_DISABLED`。
- 不生成伪造 URL。

### AT-012 可选 Tavily 搜索

仅在有真实 Tavily API key 时执行。

步骤：

1. 设置页启用联网搜索。
2. 输入 Tavily API key。
3. 重启后端并设置：

   ```powershell
   $env:WEB_SEARCH_ENABLED="true"
   $env:WEB_SEARCH_PROVIDER="tavily"
   $env:WEB_SEARCH_API_KEY="<真实 key>"
   ```

4. 输入：

   ```text
   Find current information about Obsidian plugin development and cite URLs.
   ```

通过标准：

- Tavily 只在启用后被调用。
- 结果包含真实 URL。
- API key 不出现在控制台、后端日志、聊天或错误提示。

### AT-013 后端自动进程拉起

当前版本记录为未来项，不作为 MVP 通过条件。

步骤：

1. 不手动启动后端。
2. 启用 KnoMate 插件。
3. 打开 KnoMate 侧边栏。

当前判定：

- 插件不会自动拉起打包后的后端进程。
- 本轮结果记录为 `skipped` 或 `blocked`，原因写明“当前版本尚未接入 Obsidian/Electron child process”。
- 该项不影响 AT-001 到 AT-012 的 MVP 验收结论。

### AT-014 索引持久化和增量更新

当前版本记录为未来项，不作为 MVP 通过条件。

步骤：

1. 执行 `Rebuild KnoMate index`。
2. 重载插件。
3. 修改或删除 fixture 文件。
4. 检查索引是否自动恢复和增量更新。

当前判定：

- 当前版本需要手动重建索引。
- 索引持久化和 Vault 文件事件增量更新尚未作为通过项。
- 本轮结果记录为 `skipped` 或 `blocked`，原因写明“当前版本尚未接入持久化索引和 Vault 事件增量更新”。

## 7. 安全检查

每轮验收必须检查：

- Obsidian 开发者控制台。
- 后端终端输出。
- 侧边栏聊天记录。
- 错误提示。
- 截图或录屏。

失败条件：

- 出现 raw API key。
- 后端直接读取 Vault 路径。
- 用户未接受写回时 Vault 被修改。
- 联网搜索关闭时仍发起外部请求。

## 8. 结果记录

复制模板：

```text
test/acceptance/result-template.md
```

保存为：

```text
test/acceptance/results/YYYY-MM-DD-manual-run.md
```

如果 `results/` 目录不存在，可创建该目录。记录所有失败步骤、实际结果、日志和截图位置。
