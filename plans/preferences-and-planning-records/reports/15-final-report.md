---
brief: 15-final-report
status: partial
result: Phase summary, release gate status and Cloud follow-up written; gate items not run are listed.
worker:
  harness: claude-code
  account: default
  model: claude-sonnet-5-5
  effort: low
started: 2026-11-10T10:20:00Z
ended: 2026-11-10T11:00:00Z
attempt: 1
---

# Phase 15 final report

## What each phase delivered

| Phase | Delivered |
| ----- | --------- |
| 00 | Agent-facing text in `guidance/`, edition feature map doc, routing row, runbook, shared rules, briefs. |
| 01 | Preference registry: user scope, revisions with conflict errors, definitions, profiles, locks, `preferences_resolve`. |
| 02 | Cloud-only model guidance contracts, API and MCP inputs. |
| 03 | Seeded templates and preference texts, completeness evaluator, findings on report submit. |
| 04 | Decisions: plan-scoped numbers, revisions, typed references, impact, `decision_*` tools. |
| 05 | Brief size, parent Briefs, snapshots, Brief Context Builder. |
| 06 | Model allow/deny, size limits, feature catalog, delegation limits, Codex goal handling. |
| 07 | Planning folder parser, `plan_import`, `eight76 plans import/export`. |
| 08 | Usage ledger, daemon readers, `usage_summary`, budgets. |
| 09 | Per-Execution changed files, commit mapping, descriptive Run titles. |
| 10 | Decision and Progressive Docs staleness, `docs_check`. |
| 11 | Repository instruction archive importer. |
| 12 | Settings, decisions, Run/Brief UI. |
| 13 | Monorepo hosted provider and Console editor exist on `feat/projects-model-guidance`; pin bumped to Community HEAD in this pass (SDK refresh not done). |
| 14 | Typed edition feature map and test. |
| 16 | Profiles, edition locks, `preferenceDefinitions` slot (hosted half applied in this pass). |
| 17 | Execution Reviews, Findings, Corrections, quality queries, UI, machine scan, escaped defects. Final pass moved flags and keys into columns (`escaped`, `machineKey`, `updatedBy*`) and added the API `label`. |

## Release gate (plan section 13)

| Item | Status |
| ---- | ------ |
| Unit suites in touched SDK/API/MCP/CLI modules | Observed this pass: SDK (1785 passed), API reviews and delivery, MCP review tools. CLI not run this pass. |
| MCP typecheck | Observed (no errors). |
| CLI typecheck | Not run. |
| Web, API and SDK types | Not checkable on this host. |
| Delivery-db integration tests (decisions, references, import, usage dedupe) | Partly observed: usage migration and `countOpenChildren` pass on `delivery_test`. Three older managed-delegation tests fail on `projects/delegation-limit-reached`. Plan import round trip and decision tests not run. |
| `plans/agent-delegation` import check | Parser counts observed; API import and second-run idempotence not run (no API reachable). |
| Real `codex exec` child creating a goal | Not run. |
| Agent-delegation incident replay suite | Not run. |
| Edition feature map test | Not run this pass. |

## Open items

- Plan import round trip DB test; second-run idempotence against a live API.
- SDK refresh in the monorepo (needs an SDK build, forbidden on this host).
- Codes `projects/feature-not-allowed` and `projects/usage-tracking-disabled` from `guidance/errors.md` are not in `apps/api/src/http/errors.ts`.
- Correction standard headings (`guidance/reviews.md`) are not installed in the `correction_create` flow beyond the description line.
- 876 storage copy (Part E) not created.
- `headRevision` has no producer, so correction handoff `sourceRevision` stays null.

## Cloud follow-up spec

- Hosted profiles: provide `preferenceDefaults` per edition and apply a profile at organization creation.
- Entitlement locks: lock preferences through the `edition` source from the entitlement snapshot.
- Usage dashboards: build over `usage_summary` and `AgentLimitSnapshot`, labelled as estimates; Billing owns real charges.
- Onboarding questions: ask for plans in repo, goals, cycles and writing style, and store them as organization preferences.
