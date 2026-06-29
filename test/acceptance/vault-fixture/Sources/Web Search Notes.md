---
title: Web Search Notes
tags:
  - search
  - tavily
  - citations
---

# Web Search Notes

KnoMate web search is optional. It must be disabled by default and only run after the user explicitly enables it and configures a provider API key.

## Tavily

Tavily is the MVP web search provider. Search results should be mapped to title, URL, and snippet so generated research summaries can cite web sources.

## Safety Rule

If web search is disabled, the agent should not call an external search provider. It should explain that only local knowledge is being used.

## Acceptance Keywords

Tavily web search disabled by default URL citation.
