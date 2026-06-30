# KnoMate MVP 人工验收测试包

更新日期：2026-06-30

本目录包含 KnoMate MVP 的人工验收材料，用于在真实 Obsidian 开发 Vault 中验证系统是否可安装、可连接、可检索、可对话、可写回，并确认无运行时 mock 或假数据依赖。

## 目录结构

```text
test/acceptance/
  README.md                       验收包总览
  manual-acceptance-steps.md      逐步人工验收流程
  acceptance-cases.json           结构化用例清单
  test-data.md                    测试数据说明、推荐提示词和预期命中
  result-template.md              验收结果记录模板
  vault-fixture/                  可复制到 Obsidian Vault 的真实 Markdown 测试数据
```

## 当前真实能力基线

当前代码已具备：

- 插件真实设置页。
- 插件 WebSocket 客户端。
- 侧边栏消息发送和异步后端回复刷新。
- 本地 Markdown 解析与关键词索引重建。
- 插件工具执行：读当前笔记、按路径读笔记、搜索笔记、生成写回预览。
- 写回预览接受/拒绝 UI。
- 接受后通过 Obsidian Vault API 执行 create、append、update。
- 禁用联网搜索 Provider 和 Tavily Provider。
- 结构化错误与 API key 脱敏。

仍属于环境依赖或后续方向：

- 插件自动拉起打包后端进程：已有 `BackendProcessManager` 抽象，尚未接入 Obsidian/Electron child process。
- 索引持久化和 Vault 文件事件增量更新。
- 语义向量索引运行时接入。
- Provider 流式 `delta` 输出。
- 会话历史持久化和重连恢复。

## 前置条件

- Windows 桌面环境。
- Obsidian 桌面版。
- Node.js `>=22.13.0`。
- npm `>=10.0.0`。
- Ollama 本地运行，且已准备一个聊天模型，例如 `llama3.1`。
- Tavily API key 仅在执行可选联网搜索用例时需要。

## 快速开始

1. 在仓库根目录执行自动化基线：

   ```bash
   npm install
   npm test
   npm run typecheck
   npm run build
   ```

2. 创建一个新的 Obsidian 开发 Vault。

3. 将 `test/acceptance/vault-fixture/` 下的内容复制到 Vault 根目录。

4. 将构建后的插件文件安装到：

   ```text
   <vault>/.obsidian/plugins/knomate/
   ```

5. 手动启动本地后端：

   ```bash
   $env:OLLAMA_MODEL="llama3.1"
   $env:OLLAMA_BASE_URL="http://localhost:11434"
   npm run build
   node backend/dist/index.js
   ```

6. 在 Obsidian 中启用 KnoMate 插件，按 `manual-acceptance-steps.md` 执行验收。

7. 复制 `result-template.md` 记录本次结果。

详细测试数据、推荐提示词和复位方式见 `test-data.md`。

## 验收结论规则

- `pass`：按步骤完成，结果符合预期。
- `fail`：步骤可执行，但结果不符合预期。
- `blocked`：外部环境缺失或当前 TODO 明确未完成。
- `not run`：本轮未执行。

任何 raw API key 出现在 Obsidian 控制台、后端日志、聊天内容、错误提示或截图中，均为验收失败。
