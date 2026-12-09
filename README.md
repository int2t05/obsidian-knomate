# KnoMate

English | [简体中文](README.zh-CN.md)

[![License: MIT](https://img.shields.io/badge/License-MIT-green?style=flat-square)](LICENSE)

**Local-first Obsidian knowledge base Agent** — search, enrich, organize, and synthesize notes directly from an Obsidian sidebar chat.

```text
Vault -> Dual-Index Retrieval -> Agent Tool Loop -> Streaming Chat -> User Confirmation -> Write-Back
```

KnoMate never modifies notes automatically: every write-back presents a diff preview and requires explicit user confirmation. Everything runs locally, and API keys are redacted from logs.

## Architecture

- **Obsidian Plugin (`plugin/`)**: Sidebar chat view, CJK bigram + IDF keyword inverted index, cosine-similarity vector index, LCS diff preview, and `VaultWriter` (via Obsidian Vault API).
- **Local Node.js Backend (`backend/`)**: `AgentLoop` + bounded `AgentRunner` (max 8 tool turns), `ToolRegistry` with Ajv JSON Schema validation, and Ollama / OpenAI-compatible SSE + NDJSON streaming providers.
- **Safety Model**: The backend has no direct filesystem access to your Vault; only retrieved titles, paths, and snippets are sent to the model. Web search is disabled by default.

## Quick Start

Requires Node.js LTS, Obsidian Desktop, and Ollama (local) or an OpenAI-compatible API.

```bash
git clone https://github.com/int2t05/obsidian-knomate.git
cd obsidian-knomate
npm install
npm run build
```

Copy `main.js`, `manifest.json`, `styles.css`, and `backend/` from `plugin/` into `<vault>/.obsidian/plugins/knomate/` and enable the plugin in Obsidian. Configure your chat and embedding providers in **Obsidian -> Settings -> KnoMate**.

## Development

```bash
npm install
npm run typecheck
npm test
npm run build
```

## License

[MIT](LICENSE)
