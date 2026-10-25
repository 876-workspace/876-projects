# Brief (Codex): rename Deliveries to Runs, serve session reports, close steps on end

Checkout: /root/projects/876-projects, branch `feat/runs-and-workflow-views` (already checked out). A Claude Sonnet agent is editing `src/features/agents/**` and `src/features/home/**` on the same branch at the same time: **do not edit those paths**. Commit only your own paths (`git add <paths>`; never `git add -A`, never reset/stash/switch branches). Issue: PROJ-26.

## 1. Rename "Delivery/Deliveries" to "Runs" (user-facing)
Product vocabulary: Goal → Issues (brief + plan) → **Runs** (one attempt: orchestrator + workers) → Executions (one per agent) → Reports.
- App routes: move `src/app/(app)/delivery/**` to `src/app/(app)/runs/**`; `src/app/(app)/reports/delivery/**` → `reports/runs/**`; `issues/[issueRef]/delivery` → `issues/[issueRef]/runs`. Keep old URLs working with permanent redirects (Next config `redirects()` or proxy; read the version-local guide in `node_modules/next/dist/docs/` first).
- Navigation labels, page titles, metadata, headings, empty states, buttons: "Delivery"/"Deliveries" → "Runs"; "AI delivery" → "AI runs". Update every in-app link to the new paths.
- MCP: tool descriptions, server instructions and the vocabulary resource say "Run(s)" where they say delivery. Do not rename tools or remove any tool; keep MCP tests passing (update expected strings).
- API: keep existing `/delivery` HTTP routes working; add `/runs` aliases only if trivial. **No database or Prisma schema changes.** SDK method names stay (add no breaking renames).

## 2. Serve `report` on agent sessions
`AgentSession.report` (sdk/src/types/agent-sessions.ts, already added) must be filled by the agent-session list/get API: the latest `ExecutionReport` for that execution (prefer status `final`, then newest), mapped to `{ id, status, result, title, submittedAt }`; `null` when none. Batch it (one query for all sessions in a list); no N+1. Add a server test.

## 3. Ending a session closes its open steps
`session_end` with outcome `completed` must mark remaining `pending`/`in_progress` tasks `done`; with `failed`/`cancelled`/`handed_off` mark them `skipped`. Add a test.

## Done when
- `pnpm exec vitest run --config src/server/vitest.config.ts` passes (socket EPERM in your sandbox is expected; say so).
- `pnpm --filter @876/projects-mcp exec vitest run` passes, `pnpm --filter ./cli exec vitest run` passes.
- `NODE_OPTIONS=--max-old-space-size=4096 pnpm exec tsc --noEmit -p .` and `-p src/server/tsconfig.json` exit 0.
- `grep -rn "eslint-disable"` over your changed paths finds nothing new.
- Commit your work on the branch (do not push). Report: files changed, test counts before/after, anything left.
