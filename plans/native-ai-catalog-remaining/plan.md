# Native AI catalog, remaining phases

Project: PROJ
Issue: PROJ-353
Goal: Native AI catalog

Owner, 2026-12-06: finish the native AI catalog. The first delivery plan (`native-ai-catalog-delivery`) was completed early when another orchestrator's finalize closed its Run, and a completed Run's plan cannot change. Phases 1 to 4, 7, 8, 9 and 11 are committed on `feat/native-ai-catalog`. This plan carries what is left, under the same Goal and Issue.

## Summary

Left to build: connect launches to the new resolver and remove the profile refusals (Phase 5, parts 2 and 3), remove launch profiles from the CLI, MCP and routing policy (Phase 6), the catalog pages, picker and hover card (Phase 10), AI reports by family tree, effort and API-equivalent cost (Phase 12), catalog administration (Phase 13), the documentation (Phase 14) and harness logos on live view cards (Phase 15).

The Decisions and the rest of the Briefs stay with the first plan, in `plans/native-ai-catalog-delivery/`. Each Brief here names the Decisions it follows.

## Phases

| Phase | Issue | Brief |
| --- | --- | --- |
| 5 Launch targets resolved from accounts, model and effort (part 2) | PROJ-359 | 05b |
| 6 Launch profiles removed from the CLI, MCP and routing policy | PROJ-360 | 06 |
| 10 Catalog pages, model picker and model hover card | PROJ-363 | 10 |
| 12 AI reports by family tree, effort and API-equivalent cost | PROJ-365 | 12 |
| 13 Catalog administration | PROJ-366 | 13 |
| 14 AI catalog documentation | PROJ-367 | 14 |
| 15 Harness logos on live view cards | PROJ-373 | 15 |

## Out of scope

The other parts of the Goal's out-of-scope list. Reviewing the Decision records is its own Issue (PROJ-377).

## Checks

Scoped tests per phase. One full typecheck of the API, SDK, MCP, CLI and web app at the end, then merge, migrate and one deploy.
