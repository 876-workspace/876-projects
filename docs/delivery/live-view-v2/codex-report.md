# Live view v2 — Codex delivery report

Tracked in 876 Projects as PROJ-30, Execution
`agex_866c3bcbbd854ccf92afb854bf83195d`.

## Delivered

Wrote `spec.md` before implementation (287 lines after the scale follow-up). It covers workflow taxonomy,
Run/Execution/RunTask ownership, activation, native-session reuse, issue switches,
lifecycle thresholds, stages, identity, effort, todo ownership and delivery phases.

Phase 1 changes:

- One canonical root per Run. Missing parent links, duplicate roots and cycles
  cannot promote workers into separate cards. Cross-Run links never join trees.
- Session-enabled Runs include started launcher workers and roots without session
  metadata; unstarted non-session Executions are excluded.
- Root filters preserve full worker history. Ended/lost roots cannot remain in
  Live because of an active child. Both surfaces reject flat worker snapshots.
- Workers mount inside expanded root details. Collapsed cards show a bounded model
  avatar stack and agent/live/done counts.
- Connection and prompt events no longer create generic cards. Existing native
  bindings and their lock serialize todo-triggered starts; repeated prompts reuse
  the same Execution and record server activity. Initial todo plans show Planning.
- Authenticated session updates write `lastServerActivityAt` directly, independent
  of whether an adapter supplied the activity header.
- Lazy list/retrieve reconciliation cancels open Executions after one hour without
  server activity or when their Issue is completed, canceled, archived or deleted.
  Database predicates protect fresh concurrent activity. No schema change or cron.
- Lost means 15 minutes without activity and leaves Live; quiet starts at two
  minutes. Lost/ended work remains in history (`state=all` / Runs); no extra Recent
  persistence or parallel Live model was introduced.
- Assignment titles fall back to the Issue title, then harness and issue key.
  Generic roles/session names are never presentation titles.
- Root and worker progress share a thin continuous track, solid done fill, gentle
  same-hue active pulse and neutral pending track. Dense plans use bounded ticks.
  Reduced motion disables the pulse; existing theme status tokens cover both modes.
- Effort is a text chip with distinct known ordinals, including none; unknown
  strings retain their labels without an invented rank.
- Every todo component requires its owning Execution and shows its model mark and
  assignment. Finished workers retain their own lists.
- Model/provider identity is independent from harness identity. Humanized Opus
  versions retain decimal punctuation; GPT uses OpenAI marks even in Claude Code.
  Unknown provider namespaces survive prettification and receive a generic mark.

## Files changed

- `docs/delivery/live-view-v2/spec.md` and this report.
- `docs/projects/mcp-agent-guide.md`, `cli/README.md`: accurate work-start guidance.
- `cli/src/integration/hook-client.ts`, `hook-run.ts`, `integration.test.ts`:
  planning starts, connection/prompt suppression, repeated/concurrent binding tests.
- `sdk/src/types/agent-sessions.ts`: Live filter documentation only.
- `src/server/modules/agent-sessions/agent-session.mapper.ts`: assignment titles and
  canonical Run trees.
- Same module's `agent-session.repository.ts` and `.repository.test.ts`: complete
  session-Run queries, lazy expiry/closure predicates and scoped activity.
- Same module's `agent-session.service.ts` and `.service.test.ts`: root filtering,
  reconciliation, update activity and hierarchy/lifecycle regression coverage.
- `src/features/agents/agents-page.tsx` and `.test.tsx`: root filtering, shared owned
  detail todos, collapsed hierarchy and presentation regression tests.
- `src/features/agents/presence/adapter.ts`, `agent-row.tsx`, `execution-list.tsx`,
  `live-scope-card.tsx`, `live-todos.tsx`: titles, liveness, hierarchy and ownership.
- Same directory's `identity.ts` / `.test.ts`, `reasoning-label.ts` / `.test.ts`,
  `task-blocks.tsx` / `.test.tsx`, `live-delivery.css`: shared visual treatments.

Home consumes the shared card and Live predicate; it needs no separate component
implementation. `harness-contracts.md` was read and never edited. Existing untracked
briefs and `plans/2026-10/` were preserved. No commits, pushes, branch changes,
resets, stashes, deployments or migrations were performed.

## Verification

| Check | Before | After |
| --- | --- | --- |
| Agents + Home | 92 passed, 7 files | 103 passed, 7 files |
| Agent-session server module | 39 cases in baseline source | 45 passed, 4 files |
| Full server default command | 4,464 passed; 1 failed; 188 skipped | 4,462 passed; 2 failed; 188 skipped; 1 worker error |
| CLI | Baseline not separately recorded; existing cases retained | 127 passed, 10 files |
| Full server, serial rerun | — | 4,471 passed; 188 skipped; 357 passed files, 23 skipped |

The baseline server failure is the five-second dynamic-import timeout in
`providers/__tests__/identity-876-host.test.ts`. An overlapping full verification
run also timed out in Billing refunds and starting the vendors worker: 4,462
passed, two failed, 188 skipped, one worker error. Concurrent SDK builds temporarily
removed compiled SDK files, causing adapter import failures; SDK build subsequently
exited zero. Two concurrent server TypeScript attempts were killed with SIGKILL
under host memory pressure. Final checks are run sequentially below.

Both required TypeScript commands exited **0** when run sequentially:

```text
NODE_OPTIONS=--max-old-space-size=4096 pnpm exec tsc --noEmit -p .
NODE_OPTIONS=--max-old-space-size=4096 pnpm exec tsc --noEmit -p src/server/tsconfig.json
```

The final full server rerun uses `--maxWorkers=1 --testTimeout=20000` to avoid
resource contention without modifying repository test configuration. It exited
**0**: 4,471 passed, 188 skipped (4,659 total), in 402.44 seconds. This includes
the previously timed-out Core identity and Billing tests, the modified session
module, and module boundary tests. The default-command failures above are not
reported as passes.

The final Agents/Home rerun exited **0**, with all 103 tests passing. The CLI
suite exited **0**, with all 127 tests passing. `pnpm build:api` exited **0**,
including Prisma client generation and the API bundle build; no migration was
applied. SDK build also exited **0**. MCP source was not changed, so its optional
suite was not run.

`pnpm lint:api` exited 1 with 49 errors and 46 warnings in unchanged files
(including existing test `any` types and direct Docs queries in scripts). No
agent-session path appeared among its findings. The boundary tests run as part of
the server suite; this standalone package has no separate boundaries script.

No new lint suppression directives were added; scanning changed paths found none.
`git diff --check` passed. No socket EPERM occurred in the runs above.

Projects tracking connected successfully. `docs_check` over all changed code paths
returned `internal/tool-error`; source-anchored `docs_write` succeeded and published
the draft unit `module:projects/live-view-v2`. The requested repository spec and
report remain the complete delivery artifacts.

## Remaining Phases 2–3

The separately authored harness audit identifies actual capture work: Claude Task
tool reconstruction; Cursor model/effort and stop correlation; Codex effective
TurnContext effort; broader OpenCode/Gemini/Cline/Command Code adapters; and one
normalized plan/subagent/model event stream. Do not assume undocumented hooks.

Phase 2 also owns first-edit activation in authorized context, exact server native
identity recovery after local-state loss, explicit issue-switch rebinding and the
expanded stage enum/inference. Current project-scoped todo activation uses the
existing claim/create-Issue contract; it does not infer issue scope from chat.
Model formatting remains at the existing presence presentation owner; exact raw
model ids remain stored server-side. Optional catalog enrichment is future work.

The current list still reads session-enabled Run history before limiting roots.
Repository pagination of candidate roots, bounded subtree reads and expanded-tree
virtualization are required before claiming capacity for thousands of Runs.
No load test or visual browser audit was performed in this phase.

Phase 3 owns setup → verify → repair → continue, parent inheritance in briefs/env,
multi-harness MCP setup offers and source-anchored progressive documentation.
Device/cloud handoff and remote control remain future work.
