# Issue and Goal close-out on merge

Project: PROJ
Issue: PROJ-323
Goal: Reliable delivery close-out

Owner, 2026-12-04: Issues and Goals stay open after their pull requests merge and deploy, and orchestrators
leave worktrees, sessions and workers behind. The orchestrator is responsible for verifying the work. Once
it merges the pull request, every Issue the pull request delivers is Done and the Goal closes when its last
Issue closes. No owner verification step sits between merge and Done.

## Summary

The only automatic close on merge runs from a GitHub webhook on a development link. 876 Projects has no
registered repository and no development links, so it never fires. `eight76 run finalize` closes only the
Run's own Issue, and only when GitHub reconcile confirms the merge, which needs the same missing connection.
The delivery-lifecycle rule tells agents that statuses flow on their own, so nobody closes anything.

This plan makes `eight76 run finalize --pr <url>` the single close-out step. The CLI confirms the merge with
`gh` and git, the API accepts that evidence when GitHub reconcile is unavailable, and finalize closes the
Run's Issue, its plan phase Issues and every Issue key named in the pull request, then completes each Goal
whose Issues are all closed, removes the merged branch's worktrees and ends the Run's sessions. The rule
text changes so agents run it right after merge. The `eight76` and `876-projects-mcp` wrappers find node
without PATH. Work happens on branch `fix/close-issues-on-merge` in `/root/wt/close-on-merge`.

## Decisions

- D01 A merge confirmed by the orchestrator's GitHub CLI closes Issues

## Phases

### Phase 1
Close-out on merge in finalize, rule text and wrapper node lookup. Brief 01. Covers PROJ-323.

### Phase 3
Sweep of delivered Issues and Goals across all projects. Brief 03. Runs now, beside Phase 1.

### Phase 2
Documentation of the close-out step. Brief 02. Runs after Phase 1 is reviewed.

## Out of scope

- Connecting raheemja/876 to the 876 Projects GitHub App. The owner installs the App; this plan works
  without it.
- `fleet-reap` and `/etc/876/fleet-rules.md`. They are host files outside this repository; the
  orchestrator changes them directly.

## Risks

- hz-main has no free worker slot and high swap. Phase 1 runs on foxy-boxy.
- Another orchestrator works on PROJ-302 to PROJ-305. If it touches `cli/src/run-finalize.ts`, whichever
  merges second rebases.

## Verification

Phase 1 runs the touched Vitest files and `pnpm --dir cli typecheck`, `pnpm --dir sdk typecheck` and the API
typecheck. After merge the orchestrator rebuilds the CLI and MCP, deploys the API, and runs
`eight76 run finalize --pr` on raheemja/876 #1105 to confirm INV-273, INV-37 and INV-41 close.
