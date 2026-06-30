# KnoMate 验收测试数据说明

更新日期：2026-06-30

## 数据位置

所有人工验收用 Markdown 测试数据位于：

```text
test/acceptance/vault-fixture/
```

执行人工验收前，将该目录下所有内容复制到 Obsidian 开发 Vault 根目录。

## 文件清单

| 文件 | 用途 | 关联用例 |
|---|---|---|
| `Daily/2026-06-29.md` | 当前活动笔记，用于 `read_current_note` 场景 | AT-005、AT-007 |
| `Research/Plato Cave.md` | 哲学和来源校验主题，用于本地搜索 | AT-006、AT-007、AT-010 |
| `Research/Local First AI.md` | 本地优先、Vault 边界、模型边界主题 | AT-006、AT-007 |
| `Projects/KnoMate MVP.md` | 写回追加和更新目标 | AT-009 |
| `Sources/Web Search Notes.md` | 联网搜索策略、Tavily、URL 引用规则 | AT-011、AT-012 |

## 推荐查询词

本地索引查询：

```text
Plato cave
local-first
Vault boundary
Tavily
write preview
source checking
```

侧边栏提示词：

```text
Summarize the local notes about Plato cave and local-first AI. Cite local note paths.
```

```text
Create a new note under KnoMate/Inbox summarizing Plato cave and local-first AI from local sources.
```

```text
Append a concise acceptance summary to Projects/KnoMate MVP.md using local sources.
```

```text
What changed in Obsidian plugin APIs this week? Use web sources if available.
```

## 预期命中

| 查询词 | 预期命中文件 | 说明 |
|---|---|---|
| `Plato cave` | `Research/Plato Cave.md` | 标题、正文和验收关键词均命中 |
| `local-first` | `Research/Local First AI.md` | frontmatter tag 和正文命中 |
| `Vault boundary` | `Research/Local First AI.md` | 隐私边界段落命中 |
| `Tavily` | `Sources/Web Search Notes.md` | 搜索 Provider 和安全规则命中 |
| `write preview` | `Projects/KnoMate MVP.md` | MVP 工作流描述命中 |

## 复位方法

写回测试会修改 Vault 中的文件。每轮验收后按以下方式复位：

1. 关闭 Obsidian 中打开的验收 Vault。
2. 删除 Vault 中本次测试生成的 `KnoMate/Inbox/`。
3. 用 `test/acceptance/vault-fixture/` 重新覆盖 Vault 中同名文件。
4. 重新打开 Vault 并执行 `Rebuild KnoMate index`。

## 数据真实性要求

- fixture 文件是真实 Markdown 笔记，不是 mock 响应。
- 人工验收不得用固定假响应替代后端、模型或 Vault 行为。
- 若模型输出不可控，以“是否调用真实链路、是否显示结构化结果、是否保护 Vault”为主要判断依据。
