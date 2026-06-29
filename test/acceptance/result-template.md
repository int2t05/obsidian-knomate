# KnoMate Manual Acceptance Result

Run date:

Tester:

Repository commit or branch:

Obsidian version:

Node version:

npm version:

Ollama version:

Chat model:

Embedding model:

Tavily enabled: yes/no

## Automated Baseline

```text
npm test:
npm run typecheck:
npm run build:
```

## Manual Case Results

| Case | Status | Notes |
|---|---|---|
| AT-001 Build artifacts | not run | |
| AT-002 Plugin loads | not run | |
| AT-003 Side panel shell | not run | |
| AT-004 Settings defaults | blocked | |
| AT-005 Backend startup lifecycle | blocked | |
| AT-006 Local vault indexing | blocked | |
| AT-007 Local-first chat task | blocked | |
| AT-008 Write preview reject | blocked | |
| AT-009 Write preview confirm | blocked | |
| AT-010 Overwrite protection | not run | |
| AT-011 Web search disabled | not run | |
| AT-012 Tavily web search | not run | |

Allowed status values:

- pass
- fail
- blocked
- not run

## Security Review

Were raw API keys visible in any of these places?

| Location | Yes/No | Evidence |
|---|---|---|
| Obsidian developer console | | |
| backend logs | | |
| chat transcript | | |
| visible UI error | | |
| screenshots | | |

## Defects Found

### Defect 1

- Case:
- Severity:
- Steps to reproduce:
- Expected:
- Actual:
- Logs/screenshots:

## Follow-Up

- [ ] File issues for failed cases.
- [ ] Re-run blocked cases after matching TODOs are implemented.
- [ ] Update docs if observed behavior differs from documented behavior.
