# Progress API for cloud agents report

## Summary

A cloud agent that has only `curl` and its handoff key can read its Briefs, start them, report progress or a blocker, and hand in its final report. Finishing follows the same rules as a local worker's final report. The agent's session stays open while it is quiet, and a handoff whose key expired more than a day ago closes by itself.

## Changes

- **Routes:** seven routes under `/handoff`, all behind one key check that runs first, also for paths no route answers.
- **Key check:** a missing, wrong, replaced, revoked or expired key and the key of a closed handoff all get the same 401. The key is checked again once the handoff is locked, so a close or a revoke that arrives at the same moment wins.
- **Limit:** 60 requests a minute for each handoff, counted in one statement, with `Retry-After` on a 429.
- **Start:** uses the placement, claim and cascade that delegation uses. The placement check is now one shared function, `prepareBriefAttempt`.
- **Finish:** the report, the end of the session, the claim, the item and the handoff's close are one transaction. The Brief and the Issue move on right after it. To allow that, `createExecutionReport` is split into the write and what follows it; its behaviour is the same.
- **Cleanup:** one condition for provider `handoff` keeps these sessions out of every job that ends sessions for being silent. When a Run closes, its open handoff items are released.
- **Expiry:** the hourly job closes up to 100 expired handoffs. It and the catalog sync cannot stop each other.
- **Large requests:** any request over its size limit now gets a 413 that names the limit, where it was a 500.

## Changed files

- `.changeset/cloud-agent-progress-api.md`
- `apps/api/src/application.ts`
- `apps/api/src/http/error-handler.ts`
- `apps/api/src/http/errors.ts`
- `apps/api/src/http/module-access.ts`
- `apps/api/src/http/routes.ts`
- `apps/api/src/modules/agent-sessions/agent-session.repository.test.ts`
- `apps/api/src/modules/agent-sessions/agent-session.repository.ts`
- `apps/api/src/modules/delivery/__tests__/delivery.brief-context.test.ts`
- `apps/api/src/modules/delivery/__tests__/delivery.delegations-http.test.ts`
- `apps/api/src/modules/delivery/__tests__/delivery.machine-repository.test.ts`
- `apps/api/src/modules/delivery/__tests__/delivery.report-service.test.ts`
- `apps/api/src/modules/delivery/delivery.context-service.ts`
- `apps/api/src/modules/delivery/delivery.execution-sweep.test.ts`
- `apps/api/src/modules/delivery/delivery.execution-sweep.ts`
- `apps/api/src/modules/delivery/delivery.managed-delegation-service.ts`
- `apps/api/src/modules/delivery/delivery.report-repository.ts`
- `apps/api/src/modules/delivery/delivery.report-service.ts`
- `apps/api/src/modules/delivery/handoff-runtime.ts`
- `apps/api/src/modules/issue-claims/issue-claim.service.ts`
- `apps/api/src/modules/work-handoffs/__tests__/agent-fixture.ts`
- `apps/api/src/modules/work-handoffs/__tests__/work-handoffs.agent-items.integration.test.ts`
- `apps/api/src/modules/work-handoffs/__tests__/work-handoffs.agent-keys.integration.test.ts`
- `apps/api/src/modules/work-handoffs/__tests__/work-handoffs.agent-logs.integration.test.ts`
- `apps/api/src/modules/work-handoffs/__tests__/work-handoffs.lifetime.integration.test.ts`
- `apps/api/src/modules/work-handoffs/index.ts`
- `apps/api/src/modules/work-handoffs/work-handoffs.agent-auth.ts`
- `apps/api/src/modules/work-handoffs/work-handoffs.agent-controller.ts`
- `apps/api/src/modules/work-handoffs/work-handoffs.agent-repository.ts`
- `apps/api/src/modules/work-handoffs/work-handoffs.agent-routes.ts`
- `apps/api/src/modules/work-handoffs/work-handoffs.agent-serializers.ts`
- `apps/api/src/modules/work-handoffs/work-handoffs.agent-service.ts`
- `apps/api/src/modules/work-handoffs/work-handoffs.expiry.ts`
- `apps/api/src/modules/work-handoffs/work-handoffs.repository.ts`
- `apps/api/src/modules/work-handoffs/work-handoffs.service.ts`
- `apps/api/src/worker.test.ts`
- `apps/api/src/worker.ts`
- `plans/cloud-agent-handoffs/reports/02-progress-api-for-cloud-agents.md`
- `plans/cloud-agent-handoffs/runbook.md`

## Key checks

Each case ran against a real PostgreSQL database, on all seven routes: `GET /handoff`, `GET /handoff/items/:item/brief`, `GET /handoff/decisions`, and `POST` to `start`, `update`, `blocked` and `finish`.

| Key | Result on every route |
| --- | --- |
| None | 401, same body |
| Wrong | 401, same body |
| Right characters with another prefix, and a delegation token | 401, same body |
| Revoked | 401, same body |
| Replaced | 401, same body |
| Expired | 401, same body |
| Of a closed handoff, with or without a revoke | 401, same body |
| Of a handoff that finished more than a day ago | 401, same body |
| Of another handoff | Works on its own items only. It reads and changes nothing of the first handoff, and an item number that only the first has gives 404, or 401 once its own handoff is finished |
| The platform's service token | 401 on `GET /handoff` |
| A good key while the delivery module is off | 403 |
| A good key | 200 |

A handoff key gets 401 on ordinary organization routes, as a bearer credential and in the service headers.

## Cleanup jobs

| Place | What happens to a cloud agent's session |
| --- | --- |
| `endOrphanExecutions` | Skipped by the shared condition |
| `reconcile`: `stale`, `staleChild`, `lostBinding`, `terminalBinding` | Skipped by the shared condition |
| `releaseLapsed` in `issue-claim.service.ts` | Its claim is kept while the session is open |
| `endRunExecutions`, `endClosedRunExecutions` | Still end it, and release its item |
| `endSessionDescendants` | Never reached: the session has no parent |
| `markBindingsLost` and stuck agents in `delivery.machine-repository.ts` | Never reached: both need a machine, and the binding has none |
| Dispatch and command leases in `delivery.machine-repository.ts` and `execution-request.service.ts` | Never reached: these sessions have no dispatch item. The board of machines does not list them either |
| `hasLiveRuntime` in `delivery.finalization-repository.ts`, and the counts in `delivery.recovery-service.ts` | Unchanged. They read activity to describe a Run. A quiet Run can show as interruptible after a day, but closing it still takes an explicit request, which ends the session on purpose |
| `idleExpired` in `agent-session.service.ts` | Unchanged. It hides idle sessions from the active list and ends nothing. The live view shows handoffs on their own card |
| `delivery.plan-reconcile.ts`, `issue-claim.reads.ts`, `issue-claim.pathcheck.ts`, `agent-session.mapper.ts` | Unchanged. They only show the time of the last activity |
| `touch` | Never reached: it needs the session header of an organization route, and no `/handoff` route calls it. A test checks that no heartbeat is set |

## Verification

Run on this phase's branch.

| Check | Result |
| --- | --- |
| `pnpm --filter @876/projects-api exec vitest run src/modules/work-handoffs src/modules/agent-sessions src/modules/issue-claims src/modules/delivery` | 1966 passed, 296 skipped, in 134 files (21 skipped). Run in four parts with `--shard` |
| `pnpm --filter @876/projects-api typecheck` | No errors |
| `vitest run --config vitest.delivery-db.config.ts src/modules/work-handoffs`, against a local PostgreSQL 16 | 129 passed in 5 files. The command above skips these, because they need a database |
| The other database suites for delegation, reports, finalization, notices, worker access and requests, against the same database | 163 passed, 14 failed. The same 14 fail without this phase's changes |
| `vitest run src/worker.test.ts src/http` | One failure, `review-11-route-access.test.ts` S3, which is older: its mock lacks `$queryRaw` |
| Access matrix, database suite | 3 passed, 2 failed, as in the previous phase. No `/handoff` route is reported |
| ESLint on the changed files | No errors |
| `curl` against a local server | Passed, transcript below. The server's log held neither the key nor a message |

The commands of the transcript ran against a local server and a throwaway database, with a made-up key.

```text
$ curl -sS -H "Authorization: Bearer $K" $H
{"data":{"title":"Example plan","project":"EXAMPLE","status":"open","items":[{"item":1,"brief":"example-records","title":"Example records","issue":"EXAMPLE-1","status":"waiting","message":null,"pullRequest":null},{"item":2,"brief":"example-routes","title":"Example routes","issue":"EXAMPLE-2","status":"waiting","message":null,"pullRequest":null}],"next":{"item":1,"brief":"example-records","title":"Example records","issue":"EXAMPLE-1","status":"waiting","message":null,"pullRequest":null}},"error":null}

$ curl -sS -H "Authorization: Bearer $K" $H/items/1/brief
# Example records

Build it.

$ curl -sS -X POST -H "Authorization: Bearer $K" $H/items/1/start
{"data":{"item":{"item":1,"brief":"example-records","title":"Example records","issue":"EXAMPLE-1","status":"working","message":null,"pullRequest":null},"next":{"item":2,"brief":"example-routes","title":"Example routes","issue":"EXAMPLE-2","status":"waiting","message":null,"pullRequest":null}},"error":null}

$ curl -sS -X POST -H "Authorization: Bearer $K" -H "Content-Type: application/json" -d '{"message":"Running the tests"}' $H/items/1/update
{"data":{"item":{"item":1,"brief":"example-records","title":"Example records","issue":"EXAMPLE-1","status":"working","message":"Running the tests","pullRequest":null},"next":{"item":2,"brief":"example-routes","title":"Example routes","issue":"EXAMPLE-2","status":"waiting","message":null,"pullRequest":null}},"error":null}

$ curl -sS -X POST -H "Authorization: Bearer $K" -H "Content-Type: application/json" -d '{"message":"No access to the registry"}' $H/items/1/blocked
{"data":{"item":{"item":1,"brief":"example-records","title":"Example records","issue":"EXAMPLE-1","status":"blocked","message":"No access to the registry","pullRequest":null},"next":{"item":2,"brief":"example-routes","title":"Example routes","issue":"EXAMPLE-2","status":"waiting","message":null,"pullRequest":null}},"error":null}

$ curl -sS -X POST -H "Authorization: Bearer $K" -H "Content-Type: text/markdown" --data-binary @report.md "$H/items/1/finish?result=completed&pullRequest=https://github.com/example/repository/pull/7"
{"data":{"item":{"item":1,"brief":"example-records","title":"Example records","issue":"EXAMPLE-1","status":"finished","message":"No access to the registry","pullRequest":"https://github.com/example/repository/pull/7"},"next":{"item":2,"brief":"example-routes","title":"Example routes","issue":"EXAMPLE-2","status":"waiting","message":null,"pullRequest":null}},"error":null}

$ curl -sS -w " (%{http_code})" -X POST -H "Authorization: Bearer $K" $H/items/1/start
{"data":null,"error":{"code":"projects/work-handoff-item-finished","message":"Item 1 is already finished. Send finish again to replace its report, or go on with the next item."}} (409)

$ curl -sS -w " (%{http_code})" -H "Authorization: Bearer pjho_WRONG-KEY-NOT-REAL" $H
{"data":null,"error":{"code":"projects/handoff-key-invalid","message":"This key does not work. Ask for a new prompt."}} (401)

$ curl -sS -w " (%{http_code})" -X POST $H/items/2/start
{"data":null,"error":{"code":"projects/handoff-key-invalid","message":"This key does not work. Ask for a new prompt."}} (401)
```

## Deviations

- Four older API tests failed and are fixed here, because the Brief's command runs them. The fixes are the same lines as in pull request #558, so the two merge cleanly. One was a real fault: a report with two follow-up headings passed on only the first.
- Locks are taken on the handoff, then the Run, then the session, then the item. The Brief asks for the item's row. The handoff's row covers it, and this order cannot deadlock with a Run that closes.
- Finishing with the same text but another result, or with an earlier text again, makes a new report that replaces the latest. The report's source then ends in a number, because one source can name only one report.
- Sending the same report again with a pull request adds the pull request and makes no new report.
- `partial` ends the session as handed off, as it does for a local worker.
- The pull request is linked to the Issue without a state. A link that GitHub already reported on is left as it is.
- Refusals that would name a Run or a session are replaced by one sentence without names. An open Decision is named by its number and title.
- A request with too long a message, or the wrong content type, gets a sentence that says what to send and never repeats what was sent.
- `clientCompatibility` needed no change: it serves requests without client headers also when a minimum revision is set. A test covers it.

## Known limitations

- The body is read before the key is checked, so broken JSON or a report over 256 KB is answered with 400 or 413 also without a key. Neither says anything about a key.
- When a person ends a cloud agent's session from Projects, the item stays with the agent, which can still finish it. Closing the handoff takes the item back.
- A handoff where some items were released and the rest finished stays open until it is closed or expires.
- 14 older database tests outside the Brief's command fail: 3 in `delivery.one-brief`, 5 in `delivery.publication-refresh`, 4 in `delivery.worker-auth`, 1 in `delivery.foundation` and 1 in `delivery.notices`.

## Follow-up actions

- Fix the older database tests named above.
