# eight76 worker launch, heavy queue and MCP build checks

Project: PROJ
Issue: PROJ-238
Goal: fleet-shows-machines-accounts-and-quotas

Owner, 2026-12-01: "Launch fixes on Claude3 and then deploy at the end", "Claude sonnet medium or high".

## Current behavior (verified 2026-12-01, hz-main)

- `eight76 run --brief <impbrf_…>` and `eight76 delegate --brief …` exit 1 within 2 s with
  "The request could not be processed."; the Projects API answers 404 on
  `GET /v1/organizations/<org>/delivery/briefs/<impbrf_…>` while MCP `projects_read` returns the Brief.
- `eight76 run` without `--brief` times out on `delegation.start` after 2 minutes.
- `eight76 heavy --class check -- echo hi` answers "Heavy work stopped: heavy.enqueue timed out"
  after 15 s (PROJ-239).
- MCP `projects_context` answers "This MCP build is older than the Projects API; rebuild or update"
  for the run and handoff sections.

## Phases

### Phase 1
Worker launch, heavy queue and MCP build checks (PROJ-238, PROJ-239). Brief 01.

## Workers

claude3 Sonnet medium, in a systemd unit, in the worktree `/root/wt/worker-launch-fix`.
