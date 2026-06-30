# KnoMate API 协议

更新日期：2026-06-30

## 概览

KnoMate MVP 不暴露 REST API。插件与本地后端通过 WebSocket 通信，地址由插件设置生成：

```text
ws://{backend.host}:{backend.port}
```

默认配置：

```json
{
  "host": "127.0.0.1",
  "port": 48765
}
```

所有消息均为 JSON 对象，必须包含 `event` 字段。结构化错误格式统一为：

```json
{
  "code": "INVALID_EVENT",
  "message": "事件必须包含 event 字段",
  "details": {}
}
```

## 事件总览

```mermaid
flowchart LR
    Plugin[插件] -->|user_message/tool_result/write_decision/cancel_task/heartbeat| Backend[后端]
    Backend -->|ready/message/delta/error/task_status/tool_call/write_preview| Plugin
```

后端到插件：

| 事件 | 说明 |
|---|---|
| `ready` | 连接可用 |
| `message` | 完整助手消息 |
| `delta` | 流式文本片段，协议已定义 |
| `error` | 结构化错误 |
| `task_status` | 任务阶段 |
| `tool_call` | 请求插件执行工具 |
| `write_preview` | 请求用户确认写回 |

插件到后端：

| 事件 | 说明 |
|---|---|
| `user_message` | 用户任务输入 |
| `tool_result` | 插件工具执行结果 |
| `write_decision` | 用户写回决策 |
| `cancel_task` | 取消任务 |
| `heartbeat` | 连接保活 |

## 后端事件

### ready

连接建立后发送。

```json
{
  "event": "ready",
  "connectionId": "a3c9f4"
}
```

字段：

| 字段 | 类型 | 必填 | 说明 |
|---|---|---:|---|
| `connectionId` | string | 是 | 后端生成的连接标识 |

### message

完整助手消息。

```json
{
  "event": "message",
  "taskId": "task-1",
  "content": "已找到 3 条相关笔记。"
}
```

字段：

| 字段 | 类型 | 必填 | 说明 |
|---|---|---:|---|
| `taskId` | string | 否 | 任务标识 |
| `content` | string | 是 | 完整回复 |

### delta

流式文本片段。Provider 已支持流式输出，AgentRunner 通过 onDelta 回调逐 chunk 推送。

```json
{
  "event": "delta",
  "taskId": "task-1",
  "content": "正在整理"
}
```

### error

结构化错误。

```json
{
  "event": "error",
  "taskId": "task-1",
  "error": {
    "code": "MODEL_CONFIG_MISSING",
    "message": "Agent runner is not configured"
  }
}
```

### task_status

任务阶段。

```json
{
  "event": "task_status",
  "taskId": "task-1",
  "status": "calling_model"
}
```

允许状态：

```text
idle
indexing
searching_notes
calling_model
web_searching
waiting_write_confirm
writing_note
completed
failed
cancelled
```

### tool_call

后端请求插件执行插件作用域工具。

```json
{
  "event": "tool_call",
  "taskId": "task-1",
  "callId": "call-1",
  "tool": "search_notes",
  "arguments": {
    "query": "柏拉图 洞穴",
    "topK": 8
  }
}
```

字段：

| 字段 | 类型 | 必填 | 说明 |
|---|---|---:|---|
| `taskId` | string | 是 | 任务标识 |
| `callId` | string | 是 | 工具调用标识 |
| `tool` | string | 是 | 工具名 |
| `arguments` | object | 是 | 工具参数 |

### write_preview

写回预览，插件展示给用户确认。

```json
{
  "event": "write_preview",
  "taskId": "task-1",
  "preview": {
    "proposalId": "proposal_2f40a",
    "operation": "create_note",
    "targetPath": "KnoMate/Inbox/Cave.md",
    "content": "# 洞穴比喻\n\n整理后的内容",
    "summary": "# 洞穴比喻 整理后的内容",
    "sources": [
      {
        "type": "local",
        "path": "Philosophy/Cave.md",
        "title": "洞穴比喻"
      }
    ],
    "diff": []
  }
}
```

`preview.operation` 允许值：

```text
create_note
append_to_current_note
update_note
```

## 插件事件

### user_message

用户输入任务。

```json
{
  "event": "user_message",
  "taskId": "task-1",
  "content": "根据当前笔记补全洞穴比喻的背景。"
}
```

`taskId` 可省略；后端会生成任务标识。

### tool_result

插件返回工具结果。

成功：

```json
{
  "event": "tool_result",
  "taskId": "task-1",
  "callId": "call-1",
  "ok": true,
  "result": {
    "matches": [
      {
        "path": "Philosophy/Cave.md",
        "title": "洞穴比喻",
        "heading": "背景",
        "snippet": "柏拉图在《理想国》中...",
        "score": 3,
        "sourceType": "keyword"
      }
    ]
  }
}
```

失败：

```json
{
  "event": "tool_result",
  "taskId": "task-1",
  "callId": "call-1",
  "ok": false,
  "error": {
    "code": "NOTE_NOT_FOUND",
    "message": "未找到笔记: Missing.md"
  }
}
```

### write_decision

用户接受或拒绝写回。

接受：

```json
{
  "event": "write_decision",
  "taskId": "task-1",
  "accepted": true,
  "proposalId": "proposal_2f40a"
}
```

拒绝：

```json
{
  "event": "write_decision",
  "taskId": "task-1",
  "accepted": false
}
```

规则：

- `accepted=true` 必须带 `proposalId`。
- 插件本地写入成功后才发送接受事件。
- 拒绝不修改 Vault。

### cancel_task

```json
{
  "event": "cancel_task",
  "taskId": "task-1"
}
```

后端会销毁待处理插件工具调用，并返回 `task_status: cancelled`。

### heartbeat

```json
{
  "event": "heartbeat",
  "timestamp": 1782810000000
}
```

后端当前以 `ready` 响应保活事件。

## 工具 API

### read_current_note

执行端：插件。只读。

请求参数：

```json
{}
```

成功响应：

```json
{
  "path": "Notes/Current.md",
  "content": "# Current\n\n正文"
}
```

失败错误：

```json
{
  "code": "NO_ACTIVE_NOTE",
  "message": "当前没有打开的 Markdown 笔记"
}
```

### search_notes

执行端：插件。只读。

请求参数：

```json
{
  "query": "知识管理",
  "topK": 8
}
```

Schema：

| 字段 | 类型 | 必填 | 约束 |
|---|---|---:|---|
| `query` | string | 是 | 长度至少 1 |
| `topK` | integer | 否 | 1 到 20 |

响应：

```json
{
  "matches": [
    {
      "path": "PKM/Index.md",
      "title": "知识管理",
      "heading": "索引",
      "snippet": "本地优先的笔记结构...",
      "score": 2,
      "sourceType": "keyword"
    }
  ]
}
```

### get_note_by_path

执行端：插件。只读。

请求参数：

```json
{
  "path": "PKM/Index.md"
}
```

成功响应：

```json
{
  "path": "PKM/Index.md",
  "content": "# 知识管理\n\n..."
}
```

未找到：

```json
{
  "code": "NOTE_NOT_FOUND",
  "message": "未找到笔记: PKM/Index.md"
}
```

### web_search

执行端：后端。只读。默认禁用。

请求参数：

```json
{
  "query": "Obsidian plugin API",
  "limit": 5
}
```

响应：

```json
{
  "ok": true,
  "results": [
    {
      "title": "Obsidian Docs",
      "url": "https://docs.obsidian.md/",
      "snippet": "..."
    }
  ]
}
```

禁用响应：

```json
{
  "ok": false,
  "error": {
    "code": "WEB_SEARCH_DISABLED",
    "message": "联网搜索未启用"
  }
}
```

### propose_note_write

执行端：插件。只生成预览，不直接写 Vault。

请求参数：

```json
{
  "action": "update_note",
  "targetPath": "PKM/Index.md",
  "content": "# 新内容",
  "previousContent": "# 旧内容"
}
```

响应：

```json
{
  "preview": {
    "proposalId": "proposal_ab12",
    "operation": "update_note",
    "targetPath": "PKM/Index.md",
    "content": "# 新内容",
    "summary": "# 新内容",
    "sources": [],
    "diff": [
      {
        "type": "removed",
        "content": "# 旧内容"
      },
      {
        "type": "added",
        "content": "# 新内容"
      }
    ]
  }
}
```

## 错误码

| 错误码 | 含义 |
|---|---|
| `INVALID_EVENT` | 事件结构无效 |
| `INVALID_JSON` | WebSocket 消息不是合法 JSON |
| `INVALID_TOOL_ARGUMENTS` | 工具参数不符合 schema |
| `UNKNOWN_TOOL` | 未知工具 |
| `MODEL_CONFIG_MISSING` | 模型配置缺失 |
| `MODEL_REQUEST_FAILED` | 模型请求失败 |
| `MODEL_TIMEOUT` | 模型请求超时 |
| `EMBEDDING_REQUEST_FAILED` | 向量请求失败 |
| `WEBSOCKET_DISCONNECTED` | WebSocket 不可用 |
| `WRITE_REJECTED` | 用户拒绝写回 |
| `WRITE_PREVIEW_REQUIRED` | 缺少待确认写回预览 |
| `WRITE_FAILED` | 写回前置校验失败 |
| `TOOL_LOOP_LIMIT_EXCEEDED` | 工具循环超过限制 |
| `WEB_SEARCH_DISABLED` | 联网搜索未启用 |
| `WEB_SEARCH_REQUEST_FAILED` | 联网搜索请求失败 |
| `PLUGIN_TOOL_TIMEOUT` | 插件工具超时 |
| `INDEX_NOT_READY` | 索引不可用 |
| `NOTE_NOT_FOUND` | 笔记不存在 |
| `NO_ACTIVE_NOTE` | 当前没有打开 Markdown 笔记 |
| `VAULT_WRITE_FAILED` | Vault 写入失败 |
