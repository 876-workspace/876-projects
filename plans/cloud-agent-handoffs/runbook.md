# Runbook

## Status

| Phase | Brief | Issue | Branch | Worker | Status |
| --- | --- | --- | --- | --- | --- |
| 1 | 01 | PROJ-1181 | feature/cloud-agent-handoffs-01-records | Claude Duet | Merged in #564 |
| 2 | 02 | PROJ-1182 | feature/cloud-agent-handoffs-02-progress-api | Claude Duet | Merged in #566 |
| 3 | 03 | PROJ-1183 | feature/cloud-agent-handoffs-03-commands | Claude Duet | Merged in #567 |
| 4 | 04 | PROJ-1184 | feature/cloud-agent-handoffs-04-live-view | Claude Duet | Merged in #568 |
| 4a | 04a | Child of phase 4 | feature/cloud-agent-handoffs | Claude Sonnet, high | Ready |
| 5 | 05 | PROJ-1185 | None | Docs worker | After the deploy |

## Branches

- Integration branch: `feature/cloud-agent-handoffs`.
- Each phase branches from the one before and opens one pull request. The first targets the integration branch; each later one targets the previous phase's branch and is retargeted when that merges.
- One pull request goes to `main` when phases 1 to 4 are merged.
- `feature/ai-usage-ring-reliability` also changes `apps/api/src/modules/delivery`. Whichever reaches `main` second merges `main` first and reruns its tests.

## Review

The orchestrator reviews every diff in full. Phase 2 needs the most care: check by hand that every `/handoff` route runs the key check, that no log contains a key, and that each cleanup job skips these sessions.

## Release

1. Agree the release owner with the other orchestrators.
2. Back up the database and apply the migration.
3. Deploy the API, then the web app, once.
4. Rebuild the CLI and MCP on both machines.

## Acceptance

1. Create a handoff for one small Brief and paste the prompt into Claude Duet.
2. Read each state in the live view: waiting, updated, blocked, finished.
3. Confirm that the report is in Projects without an import, and the Issue is In review.
4. Leave a started handoff quiet for more than an hour and confirm that its session is still open.
5. Revoke the key and confirm that the next request returns 401.
6. Try the key on an ordinary API route and confirm that it is refused.
