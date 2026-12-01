# Report 09: documentation drafts

Drafts only. Nothing published, committed or written through MCP. No migration. No code changed and no checks run (documentation only).

## What changed

Five drafts in `plans/fleet-board/docs-drafts/`:

- `usage-collection.md`: how usage is collected, one account per login, the four dimensions, history and retention, what is never collected (D04), quota never blocks a launch.
- `issue-claims.md`: claims, `ISSUE_CLAIMED` and `SCOPE_CONFLICT`, `eight76 claim` claim-or-create, the edit-time path check, uncommitted work, teammate visibility.
- `fleet-board.md`: execution requests, admission, exit classes, heavy leases, the Machines, Usage and Queue pages, and the live view (Brief 01 fixes B, D, E, F, G, H plus the Brief 08 user grouping).
- `orchestrator-digest.md`: digest contents, revision cursor, hooks, `eight76 wait --fleet`.
- `record-writing.md`: Brief 10's Issue, Goal and Brief text check and the planning-folder import check.

Sources: reports 01 to 08 and 10 and `plan.md`. I did not re-read the merged code line by line, so each draft rests on those reports.

## Open points before publishing

- `eight76 hook path-check` is not installed by `cli/src/integration/hook-config.ts` (grep found no entry). Report 04 listed that wiring as left to the orchestrator. The claims page says the edit-time check works, so confirm the wiring first.
- Report 08: the server does not yet set a session's user, and the daemon's `failing` and `unsupported` collector states are not sent to the server. Both are stated in the drafts.
- The drafts name no target project. Publish with `docs.write` once the orchestrator confirms the merge.
