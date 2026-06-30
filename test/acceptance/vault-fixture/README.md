# KnoMate 验收 Vault Fixture

将本目录下的全部内容复制到 Obsidian 开发 Vault 根目录，用于人工验收。这里的文件是真实 Markdown 笔记，不是 mock 响应。

## 文件用途

| 文件 | 用途 |
|---|---|
| `Research/Plato Cave.md` | 验证哲学主题、本地知识检索和来源路径引用。 |
| `Research/Local First AI.md` | 验证本地优先、隐私边界、插件与后端职责边界。 |
| `Projects/KnoMate MVP.md` | 验证写回预览接受后的 append/update 行为。 |
| `Sources/Web Search Notes.md` | 验证联网搜索开关、Tavily 策略和 URL 引用规则。 |
| `Daily/2026-06-29.md` | 作为当前活动笔记，验证 `read_current_note` 场景。 |

## 预期搜索词

- `Plato cave`
- `local-first`
- `Vault boundary`
- `Tavily`
- `write preview`
- `source checking`

## 复位方式

写回测试可能会修改 Vault 文件。每轮验收后：

1. 删除本轮生成的 `KnoMate/Inbox/`。
2. 用本目录重新覆盖 Vault 中同名文件。
3. 重新执行 `Rebuild KnoMate index`。
