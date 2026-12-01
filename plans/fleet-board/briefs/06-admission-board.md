# Brief 06: shared execution board and heavy-operation leases (plan Phase 3, PROJ-215 and PROJ-216)

Work only in `/root/wt/plan-fleet-board` (branch `feature/fleet-board`), on top of the committed earlier phases. Read `AGENTS.md`, `plans/fleet-board/plan.md` (all of "The rule that governs every phase", Decisions, "Issue claims", "Taken from ChatGPT's second plan") and the reports of earlier briefs in `plans/fleet-board/reports/`. Search for the existing owner before adding behaviour; extend, never duplicate.

Constraints: no commits, pushes, deploys, applied migrations or MCP writes; additive migration files only. Checks one at a time through `eight76 heavy --class check`, typechecks with `NODE_OPTIONS=--max-old-space-size=4096` only when `free -m` shows at least 4.5 GB available (otherwise `--max-wait 30m`; another orchestrator shares hz-main); scoped vitest with `--maxWorkers=1`, never the full suite. Never delete, skip or loosen a test. No compatibility shims. No model turns, polling loops or new MCP tools.

Critical concurrency work; be precise.
- Reuse `RunDispatchItem` (and its attempts) as the execution request before adding anything; add only what it lacks. Request states: requested, queued, blocked, reserved, starting, running, recovering, completed, failed, cancelled, expired; every wait carries a reason code (MACHINE_AT_CAPACITY, MEMORY_PRESSURE, INSUFFICIENT_MEMORY, DEPENDENCY_PENDING, ISSUE_CLAIMED, SCOPE_CONFLICT, OPERATION_LOCK_HELD, ACCOUNT_AUTH_REQUIRED, MACHINE_OFFLINE).
- Atomic server claim per machine (one claim at a time, loser re-queues); reservation acknowledged only when the process has started; expiry after 2 h unclaimed; a lapsed lease is reconciled against the machine's real processes before its work is reassigned.
- Fair share: at most one queued request per orchestrator per machine; first come, first served, but no head-of-line blocking (a later request that can run safely runs) and aging against starvation.
- Quota ranks but never refuses (owner rule).
- `eight76 delegate` / `delegate.start` post the request and block until admitted (`--max-wait`); `--move` may move it to another machine or account in the route list. Waiting happens in the daemon, never in model turns.
- `queue.ts` admission takes the server claim, then the existing slot and memory checks. `eight76 heavy` classes (check, test, build, migrate, deploy) become leases with per-machine concurrency from memory and measured costs per repository (extend `costs.ts`); results reused when commit, working-tree hash, command and environment match.
- Classify exits: completed, failed, cancelled, quota, auth, OOM, external kill, machine lost, unknown; an OOM kill is never quota.
- `eight76 fleet board`: every request by machine with orchestrator, Issue, age and reason.
- Race tests: two orchestrators claiming the last slot; an orchestrator dying while holding a claim; a machine rebooting mid-run; ten concurrent heavy checks on one commit run one.

Report: `plans/fleet-board/reports/06-admission-board-report.md` with what changed (file:line), the migration file if any, and every check with its real command and result.
