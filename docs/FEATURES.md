# KnoMate Features

Date: 2026-06-29

## Overview

KnoMate is an Obsidian desktop plugin plus a local Node.js backend for local-first personal knowledge tasks. The current implementation is an MVP work-in-progress: protocol, backend runtime, provider integrations, local indexing primitives, plugin registration, and writeback safety boundaries are implemented and tested; production Obsidian transport and full UI interaction remain open.

## Implemented Features

### Obsidian Plugin Shell

- Registers a KnoMate side-panel view type.
- Registers MVP commands for opening chat, rebuilding index, and showing index status.
- Provides a compact side-panel layout using Obsidian CSS variables.
- Stores plugin settings with safe defaults.

### Backend Agent Runtime

- Runs a WebSocket server for plugin/backend communication.
- Handles `user_message` events through an injected `AgentRunner`.
- Emits task status and final assistant messages.
- Uses `AgentRunner`, `ToolRegistry`, and backend runtime wiring to support tool loops.

### Model Providers

- Supports real Ollama chat calls through `/api/chat`.
- Supports real OpenAI-compatible chat completion calls.
- Maps provider tool calls into the shared KnoMate tool-call protocol.
- Masks API keys in OpenAI-compatible error messages.

### Local Search And Indexing Primitives

- Parses Markdown title, tags, headings, and chunks.
- Supports keyword search over path, title, heading, tags, and body content.
- Supports vector search through pluggable embedding providers.
- Includes an Ollama embedding provider for local-first semantic retrieval.
- Provides keyword/vector result merging with path/heading de-duplication.

### Plugin Tool Execution

- Executes `read_current_note`, `search_notes`, `get_note_by_path`, and `propose_note_write` through plugin-side adapters.
- Validates tool arguments with shared schemas before adapter calls.
- Keeps Vault reads and write proposals on the plugin side.

### Writeback Safety

- Generates typed write previews with `proposalId`, `operation`, target path, content, summary, sources, and diff data.
- Requires confirmation before real Vault writes.
- Refuses to overwrite an existing note during `create_note`.
- Does not implement delete, move, scheduled write, or bulk rewrite operations.

### Optional Web Search

- Keeps web search disabled by default.
- Supports Tavily search only when explicitly configured and enabled.
- Returns URL-backed web search results for citation.

## Not Yet Complete

The open implementation items are tracked in `docs/MVP_IMPLEMENTATION_STATUS.md` and matching code `TODO` comments. The largest remaining areas are:

- Production WebSocket transport in the plugin.
- Real backend child-process startup and shutdown from Obsidian.
- Full Obsidian `SettingTab` controls.
- Fully interactive chat UI with write-preview confirmation.
- Persistent index and chat-history storage through Obsidian plugin data.
- Vault event integration for incremental index updates.

## Validation

Current automated validation:

```bash
npm test
npm run typecheck
npm run build
```
