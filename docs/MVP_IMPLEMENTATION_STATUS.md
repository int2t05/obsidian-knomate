# KnoMate MVP Implementation Status

Date: 2026-06-29

## Implemented

- Shared protocol now defines typed write preview payloads, source references, write decision validation, and MVP error codes.
- Backend now has real Ollama and OpenAI-compatible chat providers, including tool-call mapping and API-key-safe error handling.
- Backend now has a runtime factory that wires `AgentRunner`, `ToolRegistry`, plugin-scope tools, and backend `web_search`.
- WebSocket server now handles `user_message` by running the injected agent runner and emitting task status plus final messages.
- Tavily web search provider is implemented behind explicit configuration; disabled search remains the default behavior.
- Plugin now registers the chat view, settings entry, MVP commands, and a compact Obsidian side-panel shell.
- Plugin client now dispatches `tool_call` events to an injected plugin tool executor and stores `write_preview` payloads for UI confirmation.
- Plugin settings now include Ollama embedding model configuration and default Tavily provider selection while keeping web search disabled.
- Plugin indexing now includes an Ollama embedding provider and a keyword/vector result merge helper with de-duplication.
- Write preview now carries `proposalId`, `operation`, `content`, `sources`, `summary`, and diff data.
- Vault writer now refuses to overwrite an existing note during `create_note`.

## Verified

```bash
npm test
npm run typecheck
npm run build
```

Current automated coverage: 23 test files, 62 tests.

## Open TODOs

- `plugin/src/backend/BackendProcessManager.ts`: wire real Electron/Obsidian child-process startup, health checks, log path handling, and shutdown.
- `plugin/src/main.ts`: close the WebSocket transport and stop the plugin-started backend process during unload.
- `plugin/src/ws/KnoMateClient.ts`: add the production WebSocket transport with `sendUserMessage`, `sendToolResult`, `sendWriteDecision`, and reconnect queue behavior.
- `plugin/src/views/KnoMateView.ts`: connect the text input to `KnoMateClient`, render message/delta state, and show actionable write-preview confirmation UI.
- `plugin/src/settings/KnoMateSettingTab.ts`: replace the setting-group skeleton with real Obsidian controls and password-style API key inputs.
- `plugin/src/indexing/IndexStore.ts`: persist files/chunks/keyword/vector snapshots through Obsidian plugin data and support corrupted-index rebuild.
- `plugin/src/indexing/VectorIndex.ts`: persist vector entries and update/remove chunks on Vault modify/delete/rename events.
- `plugin/src/chat/messageHistoryStore.ts`: persist chat history in plugin data and restore current session context after reconnect.

## Manual Validation Still Required

- Load the built plugin in an Obsidian development vault.
- Configure Ollama chat and embedding models.
- Rebuild index and verify real Vault markdown search quality.
- Run a full chat task through the side panel after wiring the production WebSocket transport and confirm status updates.
- Confirm `write_preview` UI rendering and create/append/update writeback behavior in Obsidian.
- Verify Tavily search with a real API key only after explicitly enabling web search.
- Inspect generated logs and UI errors to confirm API keys are not exposed.
