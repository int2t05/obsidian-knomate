# KnoMate API 协议

## 概览

插件与后端通过 WebSocket 通信，地址格式：

```text
ws://{host}:{port}
```

默认 `127.0.0.1:48765`。所有消息为 JSON 对象，必须含 `event` 字段。

结构化错误：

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
    Plugin[插件] -->|user_message<br/>tool_result<br/>write_decision<br/>cancel_task<br/>heartbeat| Backend[后端]
    Backend -->|ready<br/>message<br/>delta<br/>error<br/>task_status<br/>tool_call<br/>write_preview| Plugin
```

| 方向 | 事件 | 说明 |
|---|---|---|
| 后端→插件 | `ready` | 连接可用 |
| 后端→插件 | `message` | 完整助手消息 |
| 后端→插件 | `delta` | 流式文本片段 |
| 后端→插件 | `error` | 结构化错误 |
| 后端→插件 | `task_status` | 任务阶段 |
| 后端→插件 | `tool_call` | 请求插件执行工具 |
| 后端→插件 | `write_preview` | 请求用户确认写回 |
| 插件→后端 | `user_message` | 用户任务输入 |
| 插件→后端 | `tool_result` | 工具执行结果 |
| 插件→后端 | `write_decision` | 用户写回决策 |
| 插件→后端 | `cancel_task` | 取消任务 |
| 插件→后端 | `heartbeat` | 连接保活 |

## 后端事件

### ready

```json
{
  "event": "ready",
  "connectionId": "a3c9f4"
}
```

| 字段 | 类型 | 必填 | 说明 |
|---|---|---|---|
| `connectionId` | string | 是 | 连接标识 |

### message

```json
{
  "event": "message",
  "taskId": "task-1",
  "content": "已找到 3 条相关笔记。"
}
```

| 字段 | 类型 | 必填 | 说明 |
|---|---|---|---|
| `taskId` | string | 否 | 任务标识 |
| `content` | string | 是 | 完整回复 |

### delta

流式文本片段。

```json
{
  "event": "delta",
  "taskId": "task-1",
  "content": "正在整理"
}
```

### error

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

```json
{
  "event": "task_status",
  "taskId": "task-1",
  "status": "calling_model"
}
```

允许状态：`idle`、`indexing`、`searching_notes`、`calling_model`、`web_searching`、`waiting_write_confirm`、`writing_note`、`completed`、`failed`、`cancelled`。

### tool_call

后端请求插件执行工具。

```json
{
  "event": "tool_call",
  "taskId": "task-1",
  "callId": "call-1",
  "tool": "search_notes",
  "arguments": {
    "query": "洞穴比喻",
    "topK": 8
  }
}
```

| 字段 | 类型 | 必填 | 说明 |
|---|---|---|---|
| `taskId` | string | 是 | 任务标识 |
| `callId` | string | 是 | 调用标识 |
| `tool` | string | 是 | 工具名 |
| `arguments` | object | 是 | 工具参数 |

### write_preview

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

`operation` 允许值：`create_note`、`append_to_current_note`、`update_note`。

`sources` 项：`{ type: "local", path, title?, heading? }` 或 `{ type: "web", url, title? }`。

`diff` 项：`{ type: "added" | "removed" | "unchanged", content }`。

## 插件事件

### user_message

```json
{
  "event": "user_message",
  "taskId": "task-1",
  "content": "根据当前笔记补全洞穴比喻。",
  "messages": [
    { "role": "user", "content": "你好" },
    { "role": "assistant", "content": "你好！有什么可以帮你的？" }
  ]
}
```

| 字段 | 类型 | 必填 | 说明 |
|---|---|---|---|
| `taskId` | string | 否 | 任务标识，后端自动生成 |
| `content` | string | 是 | 用户输入 |
| `messages` | array | 否 | 多轮对话历史（user/assistant 消息），不含 system |

### tool_result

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

规则：`accepted=true` 必须带 `proposalId`；插件本地写入成功后发送接受事件；拒绝不修改 Vault。

### cancel_task

```json
{
  "event": "cancel_task",
  "taskId": "task-1"
}
```

后端销毁待处理工具调用并返回 `task_status: cancelled`。

### heartbeat

```json
{
  "event": "heartbeat",
  "timestamp": 1782810000000
}
```

后端以 `ready` 响应。

## 工具 API

### read_current_note — 插件执行，只读

参数：无。

成功响应：

```json
{ "path": "Notes/Current.md", "content": "# Current\n\n正文" }
```

失败：`NO_ACTIVE_NOTE` — 当前无打开 Markdown 笔记。

### search_notes — 插件执行，只读

参数：

| 字段 | 类型 | 必填 | 约束 |
|---|---|---|---|
| `query` | string | 是 | 长度 ≥1 |
| `topK` | integer | 否 | 1–20，默认 8 |

成功响应：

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

`sourceType` 为 `"keyword"` 或 `"vector"`。

### get_note_by_path — 插件执行，只读

参数：`path` (string, 必填, 长度 ≥1)。

成功响应：`{ "path": "...", "content": "..." }`。

失败：`NOTE_NOT_FOUND`。

### web_search — 后端执行，只读，默认禁用

参数：

| 字段 | 类型 | 必填 | 约束 |
|---|---|---|---|
| `query` | string | 是 | 长度 ≥1 |
| `limit` | integer | 否 | 1–10 |

成功响应：

```json
{
  "ok": true,
  "results": [
    { "title": "Obsidian Docs", "url": "https://docs.obsidian.md/", "snippet": "..." }
  ]
}
```

禁用时：`{ "ok": false, "error": { "code": "WEB_SEARCH_DISABLED", "message": "联网搜索未启用" } }`。

### propose_note_write — 插件执行，需确认

参数：

| 字段 | 类型 | 必填 | 说明 |
|---|---|---|---|
| `action` | enum | 是 | `create_note` / `append_to_current_note` / `update_note` |
| `targetPath` | string | 是 | 目标路径 |
| `content` | string | 是 | 写入内容 |
| `previousContent` | string | 否 | 更新时的原文（用于 diff） |

成功响应：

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
      { "type": "removed", "content": "# 旧内容" },
      { "type": "added", "content": "# 新内容" }
    ]
  }
}
```

## 错误码

| 错误码 | 含义 |
|---|---|
| `INVALID_EVENT` | 事件结构无效 |
| `INVALID_JSON` | 消息非合法 JSON |
| `INVALID_TOOL_ARGUMENTS` | 工具参数不符合 schema |
| `UNKNOWN_TOOL` | 未注册工具 |
| `MODEL_CONFIG_MISSING` | 模型配置缺失 |
| `MODEL_REQUEST_FAILED` | 模型请求失败 |
| `MODEL_TIMEOUT` | 模型请求超时 |
| `EMBEDDING_REQUEST_FAILED` | 向量请求失败 |
| `WEBSOCKET_DISCONNECTED` | WebSocket 不可用 |
| `WRITE_REJECTED` | 用户拒绝写回 |
| `WRITE_PREVIEW_REQUIRED` | 缺少待确认预览 |
| `WRITE_FAILED` | 写回前置校验失败 |
| `TOOL_LOOP_LIMIT_EXCEEDED` | 工具循环超限 |
| `WEB_SEARCH_DISABLED` | 联网搜索未启用 |
| `WEB_SEARCH_REQUEST_FAILED` | 联网搜索请求失败 |
| `PLUGIN_TOOL_TIMEOUT` | 插件工具超时 |
| `INDEX_NOT_READY` | 索引不可用 |
| `NOTE_NOT_FOUND` | 笔记不存在 |
| `NO_ACTIVE_NOTE` | 无打开 Markdown 笔记 |
| `VAULT_WRITE_FAILED` | Vault 写入失败 |
