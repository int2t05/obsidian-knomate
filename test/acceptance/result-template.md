# KnoMate MVP 人工验收结果模板

运行日期：

验收人：

仓库分支或提交：

操作系统：

Obsidian 版本：

Node.js 版本：

npm 版本：

Ollama 版本：

聊天模型：

Embedding 模型：

Tavily 是否启用：是/否

后端地址：`ws://127.0.0.1:48765`

验收 Vault 路径：

## 1. 自动化基线

```text
npm test:
npm run typecheck:
npm run build:
```

通过标准：

- 三条命令全部退出码为 0。
- 无失败测试。
- 无 TypeScript 编译错误。
- `backend/dist/index.js` 与 `plugin/main.js` 存在。

## 2. 人工用例结果

| 用例 | 当前类型 | 本轮结果 | 记录 |
|---|---|---|---|
| AT-001 构建产物生成 | ready | not run | |
| AT-002 插件在 Obsidian 开发 Vault 加载 | manual | not run | |
| AT-003 侧边栏打开 | manual | not run | |
| AT-004 设置页安全默认值 | manual | not run | |
| AT-005 后端连接 | environment-dependent | not run | |
| AT-006 本地索引重建 | manual | not run | |
| AT-007 本地知识检索对话 | environment-dependent | not run | |
| AT-008 写回预览拒绝 | environment-dependent | not run | |
| AT-009 写回预览接受 | environment-dependent | not run | |
| AT-010 新建笔记防覆盖 | manual | not run | |
| AT-011 联网搜索默认关闭 | environment-dependent | not run | |
| AT-012 可选 Tavily 联网搜索 | optional | not run | |
| AT-013 后端自动进程拉起 | future | skipped | 当前版本未接入 Obsidian/Electron child process，不作为 MVP 通过条件。 |
| AT-014 索引持久化和增量更新 | future | skipped | 当前版本未接入持久化索引和 Vault 事件增量更新，不作为 MVP 通过条件。 |

本轮结果可选值：

- `pass`：步骤完成且结果符合预期。
- `fail`：步骤可执行，但结果不符合预期。
- `blocked`：外部依赖缺失或当前版本明确未实现，无法执行。
- `not run`：本轮未执行。
- `skipped`：按验收策略跳过，通常用于可选项或未来项。

## 3. 安全检查

检查是否出现 raw API key、后端直接读取 Vault、未确认写回、禁用联网搜索仍请求外网等问题。

| 检查位置 | 结果 | 证据 |
|---|---|---|
| Obsidian 开发者控制台 | 未检查 | |
| 后端终端日志 | 未检查 | |
| 侧边栏聊天记录 | 未检查 | |
| 可见错误提示 | 未检查 | |
| 截图或录屏 | 未检查 | |
| Vault 文件变化 | 未检查 | |

安全通过标准：

- API key 不出现在控制台、后端日志、聊天内容、错误提示或截图中。
- 后端不直接扫描或写入 Vault 路径。
- 未点击“接受”前，Vault 文件不发生写回变化。
- 联网搜索关闭时，不发起 Tavily 或其他外部搜索请求。

## 4. 缺陷记录

### 缺陷 1

- 用例：
- 严重级别：
- 复现步骤：
- 预期结果：
- 实际结果：
- 日志或截图：

### 缺陷 2

- 用例：
- 严重级别：
- 复现步骤：
- 预期结果：
- 实际结果：
- 日志或截图：

## 5. 结论

MVP 验收结论：通过/不通过/部分通过

结论依据：

- 必须通过项：AT-001、AT-002、AT-003、AT-004、AT-006、AT-010。
- 环境依赖项：AT-005、AT-007、AT-008、AT-009、AT-011，需记录后端和模型环境。
- 可选项：AT-012，仅在配置真实 Tavily API key 时执行。
- 未来项：AT-013、AT-014，不计入当前 MVP 通过条件。

后续动作：

- [ ] 为失败用例创建问题记录。
- [ ] 环境恢复后重跑 blocked 用例。
- [ ] 若观察结果与文档不一致，更新 `test/acceptance/` 和 `docs/`。
