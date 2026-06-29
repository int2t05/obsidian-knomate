---
title: Local First AI
tags:
  - ai
  - privacy
  - local-first
---

# Local First AI

Local-first AI keeps user data under local control whenever possible. For KnoMate, this means the Obsidian plugin owns Vault access, while the backend asks for specific note snippets through tool calls.

## Privacy Boundary

The backend must not scan or write the Vault directly. The plugin executes Vault reads, search, preview generation, and confirmed writes through Obsidian APIs.

## Model Boundary

Ollama is the default local model path. Cloud-compatible models are optional and require explicit configuration because retrieved snippets may leave the machine.

## Acceptance Keywords

local-first privacy Ollama plugin backend Vault boundary.
