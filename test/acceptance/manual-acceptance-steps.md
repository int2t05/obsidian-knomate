# KnoMate MVP Manual Acceptance Steps

Date: 2026-06-29

## 1. Purpose

This document describes the manual acceptance procedure for the KnoMate MVP in an Obsidian development vault.

The procedure intentionally separates:

- **ready cases**: expected to be executable with the current implementation,
- **blocked cases**: documented acceptance expectations that require open TODOs to be implemented first.

Use `acceptance-cases.json` as the structured case index.

## 2. Prepare The Repository

From the repository root:

```bash
npm install
npm test
npm run typecheck
npm run build
```

Expected result:

- all tests pass,
- typecheck passes,
- build passes.

Current automated baseline:

- 23 test files,
- 62 tests.

## 3. Prepare Ollama

Skip this section only if you are testing UI shell loading without model calls.

1. Start Ollama.
2. Confirm the chat model is available:

   ```bash
   ollama list
   ```

3. Pull models if needed:

   ```bash
   ollama pull llama3.1
   ollama pull nomic-embed-text
   ```

Recommended acceptance settings:

- Ollama base URL: `http://localhost:11434`
- Chat model: `llama3.1`
- Embedding model: `nomic-embed-text`

## 4. Prepare The Obsidian Development Vault

1. Create a new local folder outside the repository, for example:

   ```text
   C:\Users\86135\Desktop\KnoMate Acceptance Vault
   ```

2. Open that folder as an Obsidian vault.
3. Copy all files from:

   ```text
   test/acceptance/vault-fixture/
   ```

   into the vault root.

4. Confirm the vault contains:

   ```text
   Research/Plato Cave.md
   Research/Local First AI.md
   Projects/KnoMate MVP.md
   Sources/Web Search Notes.md
   Daily/2026-06-29.md
   ```

## 5. Install The Plugin In The Development Vault

After running `npm run build`, install the built plugin into:

```text
<vault>/.obsidian/plugins/knomate/
```

Required plugin files:

```text
manifest.json
main.js
styles.css
```

If the build outputs files in `plugin/`, copy those built files from there. If your local workflow uses symlinks, link the built plugin directory instead.

Then in Obsidian:

1. Open Settings.
2. Disable Safe Mode / enable community plugins if needed.
3. Enable `KnoMate`.
4. Watch the developer console for plugin startup errors.

Expected result:

- KnoMate enables without throwing an exception.
- KnoMate commands appear in the command palette.

## 6. Run Acceptance Cases

Record results in `result-template.md`.

### AT-001: Build Artifacts

1. Run `npm run build`.
2. Confirm backend and plugin build complete.

Pass criteria:

- build exits with code 0.
- no TypeScript errors.

### AT-002: Plugin Loads

1. Enable KnoMate in Obsidian.
2. Open the command palette.

Pass criteria:

- plugin enables successfully.
- commands are visible.

### AT-003: Side Panel Shell

1. Run command: `Open KnoMate chat`.
2. Inspect the side panel.

Pass criteria:

- `KnoMate` view opens.
- status text is visible.
- input area is visible.
- no text overlap or broken layout.

### AT-004: Settings Defaults

Current status: blocked by `plugin/src/settings/KnoMateSettingTab.ts`.

Run this after the real SettingTab controls are implemented.

Pass criteria:

- web search disabled by default,
- Tavily selected but inactive,
- API keys use password fields,
- API keys are not printed in visible UI.

### AT-005: Backend Startup Lifecycle

Current status: blocked by `plugin/src/backend/BackendProcessManager.ts`.

Run this after child-process startup is implemented.

Pass criteria:

- plugin starts backend when no healthy backend exists,
- plugin does not duplicate an already healthy backend,
- plugin unload stops plugin-started backend,
- logs do not expose API keys.

### AT-006: Local Vault Indexing

Current status: blocked by `plugin/src/indexing/IndexStore.ts` and `plugin/src/indexing/VectorIndex.ts`.

Run this after persistent index storage and Vault event integration are implemented.

Suggested manual queries:

- `Plato cave`
- `local first AI`
- `write preview`
- `Tavily search`

Pass criteria:

- keyword results find matching fixture notes,
- vector results return semantically related fixture notes,
- index survives plugin reload.

### AT-007: Local-First Chat Task

Current status: blocked by `plugin/src/ws/KnoMateClient.ts` and `plugin/src/views/KnoMateView.ts`.

Prompt:

```text
Summarize the local notes about Plato's cave and connect them to personal knowledge management. Cite local note paths.
```

Pass criteria:

- status updates are visible,
- final answer cites local paths,
- no web search runs while disabled.

### AT-008: Write Preview Rejection

Current status: blocked by `plugin/src/views/KnoMateView.ts`.

Prompt:

```text
Create a new note summarizing the relationship between Plato's cave and local-first AI.
```

When preview appears, reject it.

Pass criteria:

- preview shows operation and target path,
- rejecting does not create or modify files,
- user sees a clear rejected outcome.

### AT-009: Write Preview Confirmation

Current status: blocked by `plugin/src/views/KnoMateView.ts`.

Prompt:

```text
Append a concise implementation note to Projects/KnoMate MVP.md using local sources.
```

When preview appears, confirm it.

Pass criteria:

- target file changes only after confirmation,
- written content includes sources,
- plugin reports target path.

### AT-010: Create-Note Overwrite Protection

Target an existing path:

```text
Research/Plato Cave.md
```

Pass criteria:

- create-note operation does not overwrite the file,
- error is clear.

### AT-011: Web Search Disabled

1. Keep web search disabled.
2. Ask:

   ```text
   What changed in Obsidian plugin APIs this week?
   ```

Pass criteria:

- no Tavily request is made,
- response states that only local knowledge is available or reports disabled web search,
- no fabricated URL appears.

### AT-012: Tavily Web Search

Only run with a real Tavily API key.

1. Enable web search.
2. Configure Tavily API key.
3. Ask:

   ```text
   Find current information about Obsidian plugin development and cite URLs.
   ```

Pass criteria:

- Tavily runs only after explicit enablement,
- web sources include URLs,
- API key is absent from logs, chat, and errors.

## 7. Security Checks

During all cases, inspect:

- Obsidian developer console,
- backend logs,
- chat transcript,
- error messages.

Fail if any raw API key appears.

## 8. Result Recording

Copy `result-template.md` to a dated file, for example:

```text
test/acceptance/results/2026-06-29-manual-run.md
```

Record:

- environment,
- models,
- enabled settings,
- pass/fail/blocked,
- screenshots or notes,
- exact errors.
