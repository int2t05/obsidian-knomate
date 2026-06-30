# KnoMate MVP 人工验收结果模板

运行日期：

验收人：

仓库提交：

操作系统 / Obsidian 版本 / Node.js / npm：

Ollama 版本 / 聊天模型 / Embedding 模型：

Tavily 是否启用：是/否

## 1. 自动化基线

```text
npm test:
npm run typecheck:
npm run build:
```

全部退出码 0，无失败测试，无编译错误。

## 2. 人工用例结果

| 用例 | 本轮结果 | 记录 |
|---|---|---|
| AT-001 构建产物生成 | not run | |
| AT-002 插件加载 | not run | |
| AT-003 侧边栏 UI | not run | |
| AT-004 设置页 | not run | |
| AT-005 后端连接与自动拉起 | not run | |
| AT-006 索引重建与持久化 | not run | |
| AT-007 知识检索（流式 + 工具进度） | not run | |
| AT-008 写回预览拒绝 | not run | |
| AT-009 写回预览接受 | not run | |
| AT-010 新建笔记防覆盖 | not run | |
| AT-011 联网搜索默认关闭 | not run | |
| AT-012 可选 Tavily 联网搜索 | not run | |
| AT-013 会话历史持久化 | not run | |
| AT-014 安全检查 | not run | |

结果取值：`pass` / `fail` / `blocked` / `not run`

## 3. 安全检查

| 检查位置 | 结果 | 证据 |
|---|---|---|
| Obsidian 控制台 | 未检查 | |
| 后端终端日志 | 未检查 | |
| 聊天记录 | 未检查 | |
| 错误提示 | 未检查 | |

任一泄露 = 验收失败。

## 4. 缺陷记录

### 缺陷 1

- 用例：
- 复现步骤：
- 预期：
- 实际：

## 5. 结论

MVP 验收结论：通过 / 不通过 / 部分通过

后续动作：
- [ ] 失败用例创建 issue
- [ ] blocked 用例恢复环境后重跑
