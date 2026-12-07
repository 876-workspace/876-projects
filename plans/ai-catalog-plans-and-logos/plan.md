# AI catalog plans and logos

Project: PROJ
Issue: PROJ-694
Goal: AI catalog plans and logos

## Summary

The live Plans tab is empty and some catalog records have no logo. This delivery limits the shared plans to Anthropic, OpenAI, Google, OpenCode and GitHub Copilot, gives OpenRouter-created records their bundled logos, and applies the catalog seed on release.

## Decisions

- D01 Five providers supply the shared plans

## Phases

| Phase | Issue | Brief | Starts after |
| --- | --- | --- | --- |
| 1 Shared plans for the five providers | PROJ-694 | 01 | none |
| 2 Logos on OpenRouter catalog records | PROJ-692 | 02 | none |
| 3 Catalog seed on release (orchestrator) | PROJ-693 | none | 1, 2 |

## Risks

- OpenCode prices must come from opencode.ai; third-party pages disagree.
- Applying the seed writes to the live database. A backup is taken first.

## Verification

Scoped tests for the changed files, SDK typecheck, then the live Plans tab after release.
