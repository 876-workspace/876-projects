# Fleet board: machines, account usage and queued work in one place

Owner request, 2026-11-30. This plan joins existing Issues into one delivery and adds no parallel subsystem:

- **PROJ-215** Orchestrators see one shared board of who is running and queued on each machine before they launch (the delivery Issue)
- **PROJ-173** Orchestrators see every account's current usage at each check-in (partly built in `50da6381`)
- **PROJ-105** Fleet shows every machine, account and quota clearly (plan `wpg_a4f7623d19ca4910822e06cd2eab83d4`, 2026-11-22)
- **PROJ-216** Memory pressure and per-worker memory caps in queue admission (related; referenced by `queue-admission.test.ts`)

Goal: *Fleet monitoring and execution coordination*. PROJ-105, PROJ-173 and PROJ-216 close when the phases that finish them merge.

## The rule that governs every phase: efficiency

The owner's constraint is that this must not make orchestrators spend usage or tokens. Each phase is checked against these rules, and a design that breaks one is rejected in review:

1. **No model turn to learn anything about the fleet.** Usage comes from status commands and RPCs. Waiting happens in the daemon or the server. No `reply ok` probe, no keepalive prompt that doubles as a usage check, no agent asked to "check usage".
2. **Orchestrators don't poll.** `eight76 delegate --wait` and `heavy` block in a process, not in model turns. An orchestrator makes one call and is woken once, when its work is admitted, finishes or fails.
3. **Context is a digest with a cursor.** `projects_context` returns a `fleet` section of 15 lines or fewer, plus a revision. The next call passes the revision back and gets either a few lines of changes or `No relevant changes`. Hooks inject the digest only when the revision moved. No new MCP tools: the existing six are extended.
4. **Machines do as little as possible.** Each account is read by one machine at a time (a collection lease, with failover), not by every machine that has it configured. A reading identical to the last one only refreshes its timestamp. An exhausted account isn't re-read until near its reset time. `claude -p /usage` starts a Node process, so at most one reader runs per machine at a time.
5. **The server and network stay small.** It keeps a latest-state row per account bucket and per machine, plus change-only history. Process samples never become permanent rows. A heartbeat is sent every 60 s, but the payload goes only when something changed.
6. **Heavy checks run once.** A typecheck or test result is reused when commit, working-tree hash, command and environment match, so four workers on the same commit don't run four typechecks.

## Issue claims: no two agents on the same work (owner, 2026-11-30)

Two orchestrators fixed the same defect on 2026-11-30. Both the MCP "no user" problem and the CLI hang were taken up by this plan's worker and by the `fix/session-identity-and-cli-hangs` orchestrator. The owner wants Projects to be a shared work platform. When an agent starts on an Issue, the Issue says so, every orchestrator sees it, and nobody starts the same work twice.

- **Claim on start.** `projects_session start` with an Issue, `delegate.start`, `eight76 delegate` and `eight76 run --brief` claim the Issue. The claim records the session, orchestrator, harness, account label, machine, start time, last heartbeat and declared path scope (the Brief's `--scope` globs).
- **Status moves with the claim.** A claimed Issue moves to the workflow's started state (`In progress`). If a project's workflow has no started-type state, the claim creates one, so this works in every project. When the last claim ends, the Issue's status follows the final report, as it does today. A claim with no heartbeat for 15 minutes, whose session has also ended or whose process has gone, is released, and the Issue returns to its previous state unless a report moved it.
- **Conflicts are refused, not raced.** A second claim on a claimed Issue from a different Run returns `ISSUE_CLAIMED`, naming the holder, unless it passes `--join` (the same delivery, a reviewer, a fix pass). A claim whose path scope overlaps a live claim's scope on the same repository and branch returns `SCOPE_CONFLICT` with the other claim. The check and the claim are one transaction.
- **Live defects: one atomic "claim or create" (Brief 04).** Search-then-create is a race: two orchestrators hitting the same failure both search, both find nothing, and both create. Instead, the first action on any defect, before investigating it, is one call: `issue.claim_or_create`.
  - It takes a **fingerprint**, computed deterministically by the CLI or SDK from the failure, with no model involved: repository, component (package or top folder of the failing path), error code or exception class, and the failing command or test id. Volatile parts (ids, timestamps, PIDs, ports, temporary paths) are stripped.
  - It also takes a title, the path scope and the evidence (one line).
  - A unique key on (project, fingerprint) among open Issues means exactly one caller creates the Issue and holds the claim. Every other caller gets `ISSUE_CLAIMED` with that Issue and its holder, in the same response. Their evidence is appended as a comment, so nothing they saw is lost.
  - The loser then does one of three things: waits for the fix without tokens (`eight76 wait --issue <key>` blocks in the daemon and wakes once on `claim.released` or Issue done), works around it, or joins with `--join` if the owner assigned it.
  - Fingerprints on the same Issue merge. A fingerprint added to an existing Issue by hand or on review sends future hits there.
  - Cost: one call that returns a few lines.
- **Safety net 1: path claims at the first edit (Brief 04).** Different symptoms can share one root cause, so fingerprints won't catch every duplicate. The daemon keeps a local index of live claims' path scopes and of other agents' uncommitted changes (below), updated by events rather than polling. A harness `PreToolUse` hook on file edits checks the path against that index locally, with no API call or model turn per edit.
  - If the path belongs to another Run's live claim, the edit is blocked with one line naming the claim (Issue, holder, machine, age) and the choice to join, wait or narrow.
  - An edit to an unclaimed path extends the agent's own claim scope automatically, so the next agent is stopped.
- **Safety net 2: uncommitted work is a claim (Brief 04).** An orchestrator that never claims still leaves changed files; that is today's duplicate. The daemon reports each managed checkout's changed paths and branch on every machine (paths only, no content), as implicit claims attributed to the session whose process wrote them, or `unattributed`. Path checks and the digest treat them like claims.
- **Across machines and team members (owner, 2026-11-30).** The same Issue can be picked up by orchestrators on one machine, on two of the owner's machines, or by teammates on their own isolated laptops. So:
  - **The server is the only authority.** Claims, claim-or-create and scope extension are server transactions scoped to the organization and project, never to a machine or user. The daemon's index is a cache fed from the server: deltas ride on the heartbeat response and claim events, so it covers every machine and every member who can see the project.
  - **The first edit of an unclaimed path is checked with the server, synchronously.** Two agents on different machines could each see "unclaimed" in their local cache. So the hook's `extend` is one small server call, made only the first time a session touches a path; later edits are local. Exactly one session gets each path. The other is blocked on that edit, with the holder named.
  - **Identity is machine-independent.** Paths are repository-relative. A repository is its registered 876 Repository (or its normalized remote URL), never a local folder. Fingerprints strip absolute paths, home directories, OS path separators and harness-specific wording, so the same failure on hz-main, foxy-boxy or a teammate's Mac gives one fingerprint.
  - **Branches.** The same file on the same branch blocks. The same file on different branches warns (merge-conflict risk) but doesn't block, since parallel branches are normal.
  - **Privacy for teammates.** Other members see the minimum needed to avoid collisions: Issue, holder's name, repository, branch, paths, age, and "private machine" instead of the machine name when the machine is private. They never see the holder's account, quota or process details. Uncommitted-work claims from a member's machine are shared only for repositories registered in the organization.
  - **Machines go offline.** A teammate closing a laptop mid-work keeps their claim until it lapses (no heartbeat for 15 min and no live session). An offline machine's uncommitted-work claims stay visible as "last seen <time>". They warn instead of blocking after 24 h. Only the owner of the work, or a project admin, can release it early. Release is recorded on the Issue.
  - **No messaging needed.** Two people's agents coordinate only through these records. Comments on the Issue carry anything extra; agent-to-agent chat is later.
- **Order of checks for any agent about to change code:**
  1. claim (or claim-or-create) before investigating;
  2. a refused claim names the holder, so wait, work around or join;
  3. every edit passes the local path check.
  No step uses a model turn. Steps 1 and 2 cost one short MCP or CLI response; step 3 costs nothing in context unless it blocks.
- **Orchestrators see claims without asking.** The `projects_context` fleet digest lists live claims for the caller's projects in one line each (Issue, holder, machine, age), plus claims elsewhere that overlap the caller's paths. Claims also show on the Issue page, the board and the live view.
- **Later, not now:** agents messaging each other through Projects. Claims plus Issue comments are the foundation for it.

## What exists today (verified 2026-11-30 against the code and both machines)

| Capability | Where | State |
| --- | --- | --- |
| Token-free readers: agy `/usage` JSON per HOME, `claude -p /usage` per config directory, Codex `app-server` `account/rateLimits/read` | `cli/src/daemon/usage-readers.ts` | Work. Codex's RPC is documented as making no model turn. Re-verify the other two on each harness upgrade (a parser fixture test fails if the output changes). |
| Model-turn fallback probe | `usage-probe.ts:31-34` (`PROBE_PROMPT = 'reply ok'`, 12 per account per day) | **Breaks rule 1. Delete it.** |
| Daemon refreshes usage every 5 min and posts it through the outbox | `cli/src/daemon/index.ts:217`, `usage-snapshot.ts` | Runs on hz-main and foxy-boxy (build `abd0ee95`). Both machines read every account: **duplicate work**. |
| Latest reading per account bucket | `AgentLimitSnapshot` | Latest only, no history. |
| Accounts with owner and visibility; account instances per machine | `Account.ownerUserId`, `visibility`; `AccountInstance` | Team-ready. |
| Machines: heartbeat, facts, processes, heavy stats, drain, server commands | `Machine`, `MachineCommand`, `machine-monitor.ts` | No owner user, no visibility. |
| Per-machine slots and PSI memory admission, operation locks | `queue.ts`, `operation-lock.ts` | One machine at a time; no cross-orchestrator board. |
| Heavy-check queue | `eight76 heavy` | Per machine; no result reuse. |
| Launch ranking on quota | `usage-preflight.ts:79-93` | Ranks available accounts first; launches on an exhausted one with a warning. This is **intended**: owner, 2026-11-27, "never refuse delegation on recorded quota" (PROJ-169). |
| Fleet web page | `src/features/fleet/*` | Exists; PROJ-105 redesign not done. |
| `eight76 fleet status` | `fleet-command.ts` | Local machine only. |

Machines today: hz-main has 4 vCPU and 7.6 GB with 3 worker slots. foxy-boxy has 2 vCPU and 3.7 GB with 1 slot. hostbox hosts apps only and runs no agents.

## Defects found and their state

1. **Claude usage was read from, and workers launched on, the wrong account. Fixed 2026-11-30 (config).** The `claude-*` launch profiles set no `CLAUDE_CONFIG_DIR`, so they inherited the caller's. From a claude2 session the report showed `claude` at 53% weekly, but it was 100% used and exhausted until Dec 3. All `claude-*` profiles on hz-main and foxy-boxy now pin `/root/.claude` (backups `~/.876/profiles.json.bak-claude-config-*`). The snapshot from a claude2 session now matches direct reads. **Code guard still needed (Phase 1):** a profile for a multi-account harness without its config location must fail `profiles check` and launch.
2. **The 876 Projects MCP reads nothing (open).** `projects_read` returns zero projects and issues, and `PROJ-105` and `INV` are "not found", also from a fresh MCP process. `eight76 doctor` shows the API up and `mcp build …-dirty`. This blocks importing this plan. Fix first, separately.
3. **Stale and meaningless buckets.** agy `five_hour` rows are 1–6 days old while `weekly` is fresh, and `successful_turn` and `unknown` rows show "usage unknown".
4. **Duplicate accounts.** agy's accountRef hashes machine id + config path. 7 accounts on 2 machines must show as 7 accounts with up to 14 instances, not 14 accounts.
5. **Token-spending leftovers.** The probe above, the `agyN -p "/quota"` and `codex exec "reply ok"` routines in orchestrator notes, and the Haiku keepalive cron.

## Decisions (proposed defaults; starting Phase 1 accepts them unless the owner changes one; recorded as 876 Decisions on import)

- **D01 Zero inference.** No model turn is used to measure usage. A harness with no free reader shows `unsupported`, never an estimate. Delete the probe.
- **D02 One collector per account.** A collection lease per account on the server (TTL 10 min) picks one machine to read it. Another instance takes over when the lease lapses.
- **D03 Quota never refuses.** The owner's 2026-11-27 rule stands. Admission *ranks* on fresh readings (under 15 min) and may *wait* for a free slot or memory, but it never refuses on recorded quota. A harness-reported quota error is the only proof of exhaustion, and it updates the reading immediately. (ChatGPT proposed refusing exhausted accounts; that conflicts with this rule.)
- **D04 Private by default.** A reading carries account label, bucket, percent, reset and observation time. It never carries prompts, transcripts, credentials, environment values, command lines of unrelated processes or provider emails. Personal accounts and usage history are visible to their owner only. Operational sync is separate from product telemetry, and there is no telemetry in this plan.
- **D05 Machines belong to a person.** `Machine.ownerUserId` and `Machine.visibility` (`private` default, or `organization`). Enrollment is explicit, and the owner can disable collectors, revoke a machine and delete its history.
- **D06 Change-only history.** One append-only reading table: a row when percent moves at least 1 point, the state changes or the reset moves. Kept 90 days, with hourly aggregates kept 12 months. `AgentLimitSnapshot` stays the latest-state table. No forecasting.
- **D07 One board, atomic admission.** An *execution request* (Brief or Issue, repository and branch, preferred machine and account, memory class) is posted before launch. The server claims capacity atomically per machine (one claim at a time; the loser re-queues). The local daemon re-checks real memory before it starts the process. Outcomes: `admitted`, `queued`, `blocked` (with reason: issue already claimed, branch or worktree conflict, dependency, lock) and `cancelled`. Requests expire after 2 h unclaimed. A lapsed lease is reconciled against the machine's real processes before its work is reassigned.
- **D08 Fair share by cap.** Each orchestrator holds at most one queued request per machine. First come, first served.
- **D09 Heavy operations are leased and reused.** `eight76 heavy` classes (check, test, build, migrate, deploy) each have a concurrency limit per machine, derived from memory. Results are reused per D-rule 6 above.
- **D10 One process.** The existing `eight76 daemon` (systemd) does all collection, sync and admission on every machine. No cron, no proxy, no second service. Remove the keepalive cron's usage role; whether it stays only to roll the Claude 5-hour windows is an open question.
- **D11 Not in this plan:** T3 Code orchestrator integration, team analytics or productivity reporting, remote control of other users' machines, a new navigation structure, and any new table that duplicates Runs, Executions, harness sessions, accounts or the usage ledger.

## Taken from ChatGPT's second plan (compared 2026-11-30)

Adopted, as additions to the phases below:
- **Separate dimensions per account:** authentication, quota (`available` / `exhausted` / `unknown`), freshness (`fresh` / `aging` / `stale`) and collector health (`healthy` / `failing` / `unsupported` / `paused`). These are never folded into one status. After a known reset passes, the bucket reads `needs verification`, never an invented 100%.
- **Collector isolation:** each reader has its own timeout, backoff and health. Unsupported or signed-out accounts stop retrying. Schedules have jitter.
- **Explicit account linking:** a user-confirmed link joins two installations into one account. An installation id alone never proves two installations are the same account.
- **Process identity:** machine + boot id + PID + start time. Processes are classed as `managed` (launched by 876, controllable), `linked` or `observed` (read-only). Development process categories are allowlisted; no full process inventory is uploaded.
- **Exit classes:** completed, failed, cancelled, quota, auth, OOM, external kill, machine lost and unknown. An OOM kill is never read as quota exhaustion.
- **Reuse `RunDispatchItem`** for the queue before adding anything new. Queue states: requested, queued, blocked, reserved, starting, running, recovering, completed, failed, cancelled and expired. Every wait carries a reason code (`MACHINE_AT_CAPACITY`, `MEMORY_PRESSURE`, `ISSUE_CLAIMED`, `SCOPE_CONFLICT`, `OPERATION_LOCK_HELD`, `ACCOUNT_AUTH_REQUIRED`, …).
- **No head-of-line blocking:** a later request that can run safely runs, and aging stops starvation. A reservation is acknowledged only when the process has really started.
- **Measured heavy-operation costs per repository** (extend `costs.ts`).
- **Check `AgentLimitSnapshot`'s unique key:** `scopeModel` is nullable, so Postgres allows duplicate account-wide rows. Fix the key (Phase 2).
- **Context budget:** `No relevant changes` is one line, a normal digest is 300 tokens or fewer, and detail comes only on request, paginated.
- **Events, not polling:** `eight76 wait` and the watcher deliver `execution.*`, `claim.*`, `account.quotaExhausted` and `machine.offline`.
- **Acceptance additions:** idempotent duplicate ingestion; an older reading never overwrites a newer one; revoked enrollment stops working; a 24-hour soak on both machines measures daemon CPU, memory, writes and network.
- **History:** changes only, kept 90 days, hourly aggregates kept 12 months.

Not adopted:
- Queueing or blocking on recorded quota (conflicts with D03, the owner's never-refuse rule).
- T3 Code integration, a navigation overhaul, macOS and Windows services, a `daemon logs` command (no run logs), the 15-phase split, and new tables before the audit shows a need.

## Phases

Phase 0, outside this plan: the MCP "no user" defect (2) and the CLI hang are being fixed by the `fix/session-identity-and-cli-hangs` orchestrator. This plan doesn't touch `mcp/src/config.ts`, `mcp/src/format.ts`, `mcp/src/gateway/context.ts`, `mcp/src/index.ts` or `cli/src/integration/*` until that branch merges.

**Phase 0.5: Issue claims (first, Brief 03).** The server claim, status move, conflict refusal and release described in "Issue claims" above, wired into session start and delegation. The digest line comes in Phase 4, after the other branch merges.

**Brief 01b: ghost executions.** Executions left `running` with no live process are ended as lost by the cleanup cycle.

| # | Phase | Main surface | Closes |
| --- | --- | --- | --- |
| 1 | Correct, zero-token, deduplicated readings | CLI daemon readers, profiles, accounts | PROJ-173 readers; defects 1 (code guard), 3, 4, 5 |
| 2 | Ownership, collection lease, history | API schema + ingest | — |
| 3 | Admission board and heavy-operation leases | API + `queue.ts` + `delegate` + `heavy` | PROJ-215, PROJ-216 |
| 4 | Orchestrator digest with cursor | `projects_context`, hooks, `delegate.start` result, `fleet status` / `usage snapshot` from server | PROJ-173 Wanted 4 |
| 5 | Fleet, Usage and Queue pages, live view grouped by user | web `src/features/fleet`, live view | PROJ-105 |
| 6 | Acceptance on both machines, removal of leftovers | both machines | — |
| 7 | Documentation | 876 Projects docs | — |

### Phase 1: Correct, zero-token, deduplicated readings
- Delete the model-turn probe and its budget. Readers return `read`, `auth-required`, `unsupported` or `failed`, and nothing is estimated.
- Profile guard: Claude needs `CLAUDE_CONFIG_DIR`, agy needs `HOME` when more than one agy account exists, and Codex needs `CODEX_HOME` when more than one Codex account exists.
- Account identity: one account per provider login, with instances per machine and config path. Merge the old refs in the ledger.
- Clear buckets a fresh read no longer returns. An exhausted bucket isn't re-read until 5 min before its reset.
- Tests: captured-output fixtures per reader (fail when a harness changes its output), profile guard, bucket clearing, skip-while-exhausted.
- Check: the snapshot from claude, claude2, claude3 and Codex sessions is identical and matches direct reads for all 7 accounts.

### Phase 2: Ownership, collection lease, history
- Additive migration: machine owner and visibility, the history table, and the collection lease. Backfill the owner as each existing machine's enrolling user.
- Ingest: identical readings only refresh `observedAt`. History rows follow D06. Permissions are enforced in the service, not the UI. Tests cover two users, so the second sees no private account or machine.
- Daemon: take the lease before reading an account; send the heartbeat payload only on change.

### Phase 3: Admission board and heavy-operation leases (Codex Sol high)
- Server `execution_request` with atomic claim per machine, the D07 outcomes, expiry and reconciliation.
- `eight76 delegate` / `delegate.start` post a request and block until admitted (`--max-wait`). `--move` may move the request to another machine or account in the route list.
- `queue.ts` admission takes the server claim, then the existing slot and memory checks. `heavy` registers its classes as leases and reuses results.
- Race tests: two orchestrators claiming the last slot, an orchestrator dying while holding a claim, and a machine rebooting mid-run.

### Phase 4: Orchestrator digest with cursor
- `projects_context` `fleet` section and revision (rule 3). The `delegate.start` result says where the work went and why, or what it waits for.
- Hooks inject the digest at session start and only on a revision change.
- `eight76 fleet status`, `fleet board` and `usage snapshot` read the server and cover every machine the caller may see. `--local` reads only this machine.
- Check: an orchestrator check-in with nothing changed costs one short line.

### Phase 5: Fleet, Usage and Queue pages; live view grouped by user
- Fleet overview (machines: load, memory, reserved memory, disk, slots, running workers with Issue and orchestrator). Usage (7 accounts by provider: remaining, reset countdown, freshness, change-only history, collector health). Queue (requests and what each waits on).
- Live view groups activity by user, then project and machine, with a `Me / Organization` switch that shows only the owner today.
- Phone layout included.

### Phase 6: Acceptance on both machines; remove leftovers
- Run the acceptance list below on hz-main and foxy-boxy with real accounts. Remove the keepalive's usage role, `/root/bin` usage scripts made redundant, and notes and rules that tell agents to probe usage with prompts.

### Phase 7: Documentation
- Pages: how usage is collected and what is never collected, the fleet board and admission, and the orchestrator digest. Published to 876 Projects with `docs.write`.

## Acceptance

Usage
- All 7 accounts appear once each, with instances per machine.
- Monitoring makes zero model turns: no `reply ok` in the code, and provider usage doesn't move over 24 idle hours with the daemon running.
- Each account is read by one machine per interval.
- Unsupported or failed reads are labelled, never estimated.

Machines
- Both machines report without any orchestrator running, and they survive daemon restart and reboot.
- Running workers link to their execution and Issue. Unattributed processes stay unattributed.

Coordination
- Concurrent requests never oversubscribe a machine (race tests).
- Waiting work is re-evaluated by the daemon with no model turn.
- Four workers on one commit run one typecheck.

Privacy
- A second test user sees no private account, usage or machine.
- No credentials, environment values or unrelated process data reach the server.

Efficiency
- An unchanged check-in returns one line.
- Heartbeat bytes per hour on an idle machine are measured before and after, and are not higher.

## Routing (proposed, per fleet rules)
- Phases 1, 2, 4: Codex Sol medium. Phase 3: Codex Sol high.
- Phase 5: Gemini Neon xhigh (or Claude if the owner asks).
- Phase 6: orchestrator. Phase 7: Gemini Hydrogen.
- One worker on foxy-boxy at a time, heavy checks on hz-main through `eight76 heavy`, both machines' memory checked before each launch.

## Open questions for the owner
- **OPEN: keepalive cron.** Keep the Haiku prompt every 5 h that keeps the Claude 5-hour windows rolling (a few tokens), or remove it? Default: keep it, with no usage role.
- **OPEN: Antigravity terms.** ChatGPT says Google's consumer terms forbid automated account rotation and wrapping the agy CLI. Not verified here. Reading `/usage` on accounts you own is monitoring, not rotation, but routing work across agy, agy2 and agy3 by remaining quota may be rotation. Default: monitoring proceeds, and the owner checks the terms before automatic account choice for agy.
