Fix PROJ-193 (read it with projects_read resource issue ref PROJ-193): access requests from ended workers stay "pending" forever and show on the orchestrator's live-view card, and nobody can grant or deny them.

Work only in /root/wt/proj193 (branch fix/proj-193-expire-access-requests, based on origin/main). Do not commit; the orchestrator reviews and commits.

Root cause, already verified:
- apps/api/src/modules/delivery/delivery.repository.ts ~line 3011: decideAccessRequest returns 'not-found' when the requesting execution is terminal or its delegated token is revoked/expired, but leaves the request status 'pending'.
- apps/api/src/modules/agent-sessions/agent-session.service.ts ~line 616 (attach in treeWithReports) attaches every request with status 'pending' to the parent session; src/features/agents/presence/adapter.ts ~line 340 shows them.
- Nothing expires a request when its execution ends.

Do all of the following:
1. When an execution reaches a terminal status (find where executions end: delivery.lifecycle.ts / delivery.execution-service.ts / delivery.status-cascade.ts, and the reconcile path that ends lost executions in agent-session.repository.ts), update its pending DelegationAccessRequest rows to status 'expired' with decidedAt set, inside the same transaction.
2. In decideAccessRequest, when the execution is terminal or the token is gone, mark the request 'expired' (decidedAt set) before returning, so it never stays pending. Keep the returned error for the caller.
3. In the session tree (agent-session.service.ts attach), never attach a pending request whose requesting execution is terminal or whose token has expired. This hides the rows already stuck in the database without a data migration. Check the SDK schema (sdk/src/resources/agent-sessions.ts, sdk/src/types/agent-sessions.ts) and the UI accept 'expired' as a status if they enumerate statuses.
4. No schema migration (status is a free string). No data backfill script.
5. Add or extend tests next to the existing ones (look for access request tests in apps/api and mcp/src/delegation-access-tools / tool-authorization tests) covering: ending an execution expires its pending requests; deciding a request from an ended worker expires it; the session tree hides a pending request from a terminal execution.
6. Run typecheck and the affected test files for apps/api (and sdk if touched). Report exact commands and results.

Final report: the files changed, what each change does, and test/typecheck output.
