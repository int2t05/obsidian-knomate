# KnoMate Protocol

Date: 2026-06-29

## Overview

KnoMate does not expose a REST API. The runtime contract is a local WebSocket protocol between the Obsidian plugin and the Node.js backend, plus shared tool schemas in `shared/`.

No OpenAPI document is generated because the codebase currently has no Express, Fastify, NestJS, or REST route handlers.

## Backend Events

Backend-to-plugin events are defined in `shared/src/protocol/events.ts`.

- `ready`: backend connection is available.
- `message`: complete assistant message.
- `delta`: streaming text fragment.
- `error`: structured error with code and message.
- `task_status`: task lifecycle status.
- `tool_call`: request for the plugin to execute a plugin-scope tool.
- `write_preview`: typed write proposal for UI confirmation.

## Plugin Events

Plugin-to-backend events are defined in `shared/src/protocol/events.ts`.

- `user_message`: user task input.
- `tool_result`: result for a previous `tool_call`.
- `write_decision`: user accept/reject decision for a write proposal.
- `cancel_task`: cancel a running task.
- `heartbeat`: connection liveness event.

## Task Statuses

Task statuses are defined in `shared/src/protocol/tasks.ts`.

- `idle`
- `indexing`
- `searching_notes`
- `calling_model`
- `web_searching`
- `waiting_write_confirm`
- `writing_note`
- `completed`
- `failed`
- `cancelled`

## Built-In Tools

Tool definitions and JSON schemas are defined in `shared/src/schemas/toolSchemas.ts`.

- `read_current_note`: plugin-scope, read-only.
- `search_notes`: plugin-scope, read-only.
- `get_note_by_path`: plugin-scope, read-only.
- `web_search`: backend-scope, read-only, disabled by default.
- `propose_note_write`: plugin-scope write proposal, requires user confirmation before any Vault change.

## Write Preview Payload

Write previews are typed in `shared/src/protocol/tools.ts` and validated by `shared/src/schemas/validators.ts`.

Required fields:

- `proposalId`
- `operation`
- `targetPath`
- `content`
- `summary`
- `sources`

Optional fields:

- `diff`

Supported operations:

- `create_note`
- `append_to_current_note`
- `update_note`

Unsupported operations:

- delete note
- move note
- scheduled write
- bulk rewrite

## Security Boundaries

- Backend must not directly read or write the Obsidian Vault.
- Plugin executes all Vault-related reads and writes.
- Writeback must pass through preview and user confirmation.
- API keys must not be written to logs, chat messages, model context, or test snapshots.
- Web search is disabled unless explicitly configured.
