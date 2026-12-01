# Brief 03: Issue claims, so no two agents work on the same Issue

Plan: `plans/fleet-board/plan.md`. Read "The rule that governs every phase" and "Issue claims: no two agents on the same work". This brief is Phase 0.5.

Work only in `/root/wt/plan-fleet-board` (branch `feature/fleet-board`). Read `AGENTS.md` and `apps/api` guidance first. Another orchestrator is editing `mcp/src/config.ts`, `mcp/src/format.ts`, `mcp/src/gateway/context.ts`, `mcp/src/index.ts` and `cli/src/integration/*` in `/root/projects/876-projects`. Don't edit those files here, and don't touch that checkout.

## What exists
- `projects_session start` with an `issue` links the session to the Issue but never changes the Issue's status (`apps/api/src/modules/agent-sessions/agent-session.service.ts` ~l.715–740, `agent-session.repository.ts` ~l.835–860). Without an issue, it creates one in the default workflow state.
- Workflow states have a `category` (`apps/api/prisma/schema/work-structure.prisma`). Find the started category's key, and how Issue status changes are written, audited and emitted (find the owner; don't write a second path).
- Delegation: `delegate.start` (server workflow) and the CLI's `eight76 delegate` / `eight76 run --brief` carry `--scope` globs and a Brief with its Issue.

## Build
1. **Claim record.** Reuse an existing resource if one fits (execution, session binding, `OperationLock`). Add one only if none does, and say why. A claim holds Issue, session or execution, orchestrator (parent) session, harness, account label, machine, path scope, repository and branch, started time, last heartbeat and released time with reason. Use an additive migration file only; **do not apply it** to any database.
2. **Claim on start, in one transaction with the check.** Session start with an Issue, and delegation with a Brief whose Issue is set, create the claim. The Issue moves to the project's started-category state; if the workflow has none, create one (`In progress`, started category) for that project. Record the previous state on the claim.
3. **Conflicts.**
   - A claim on an Issue already claimed by a live claim of a different Run fails with `ISSUE_CLAIMED`, naming the holder (session, harness, machine, age). `join: true` (CLI `--join`) is allowed for the same Run, a reviewer or a fix pass.
   - A claim whose path scope overlaps a live claim's scope on the same repository and branch fails with `SCOPE_CONFLICT`, naming the other claim. A claim with no scope overlaps nothing.
4. **Release.**
   - The session or execution ends: release the claim. The status then follows the existing report-driven lifecycle. Don't duplicate that logic.
   - No heartbeat for 15 minutes, and the session has ended or its execution's process is gone: release as `lapsed`, and restore the previous state unless a report moved the Issue.
   - Put lapse detection in the existing cleanup or reconciliation cycle.
5. **Reads.**
   - The Issue read (`projects_read issue get`) includes live claims.
   - `projects_read issue list` accepts `claimed: true|false`.
   - Add a compact `claims` list for a project, as one line per claim, for the Phase 4 digest. Don't wire it into `mcp/src/gateway/context.ts`; report where it should go.
6. **SDK and CLI.**
   - SDK types for the claim and the two error codes.
   - `eight76 delegate` and `run` print the holder on `ISSUE_CLAIMED` or `SCOPE_CONFLICT` and exit non-zero. `--join` overrides.
   - Keep CLI edits out of `cli/src/integration/*`.
7. **Efficiency.** No polling, no new MCP tools, and heartbeats reuse the existing session heartbeat (no new timer).

## Tests
- Service and repository tests: claim, status move, a created started state, `ISSUE_CLAIMED`, `join`, `SCOPE_CONFLICT` (overlap and no overlap), release on end, lapse release with state restore, and two concurrent claims (exactly one wins).
- Permissions: a user who can't see the project can't see or create its claims.

## Checks
One heavy command at a time through `eight76 heavy` (hz-main has about 3.5 GB free and another orchestrator's workers):
- the API typecheck;
- scoped vitest for `apps/api/src/modules/agent-sessions` and the claim module, plus the SDK and CLI files you changed, with `--maxWorkers=1`;
- `prisma validate`.

Don't run the full suite or any migration.

## Constraints
- No commits, pushes, deploys, migrations applied, or MCP writes.
- Never delete, skip or loosen a test. No compatibility shims.

## Report
Write `plans/fleet-board/reports/03-issue-claims-report.md`. Include:
- what you built and where (file:line);
- the migration file;
- each check with its real command and result;
- where the digest line goes after the other branch merges;
- anything left for the orchestrator.
