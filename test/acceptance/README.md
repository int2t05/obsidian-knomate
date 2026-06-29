# KnoMate MVP Manual Acceptance Test Guide

Date: 2026-06-29

This directory contains the manual acceptance test pack for KnoMate MVP.

## Contents

- `manual-acceptance-steps.md`: step-by-step human validation procedure.
- `acceptance-cases.json`: structured acceptance cases and expected outcomes.
- `result-template.md`: template for recording a manual test run.
- `vault-fixture/`: Markdown notes to copy into an Obsidian development vault.

## Current Expected Result

The current implementation has automated coverage for shared protocol, backend runtime, providers, plugin tool boundaries, indexing primitives, write previews, and plugin registration.

Some full Obsidian runtime cases are expected to be blocked until the open TODOs in `docs/MVP_IMPLEMENTATION_STATUS.md` are implemented:

- production plugin WebSocket transport
- real backend child-process lifecycle
- fully interactive side-panel message sending
- real SettingTab controls
- persistent plugin data storage for index and chat history

Do not mark those blocked cases as failed product behavior unless the relevant TODO has already been completed.

## Preconditions

- Windows desktop environment with Obsidian installed.
- Node.js `>=22.13.0`.
- npm `>=10.0.0`.
- Ollama installed and running locally if testing real model calls.
- A chat model available in Ollama, for example `llama3.1`.
- An embedding model available in Ollama, for example `nomic-embed-text`.
- Tavily API key only if testing optional web search.

## Quick Start

1. Build the project from the repository root:

   ```bash
   npm install
   npm run build
   ```

2. Create an Obsidian development vault.
3. Copy `test/acceptance/vault-fixture/` contents into that vault root.
4. Install or link the built plugin into the vault under `.obsidian/plugins/knomate/`.
5. Follow `manual-acceptance-steps.md`.
6. Record findings with `result-template.md`.
