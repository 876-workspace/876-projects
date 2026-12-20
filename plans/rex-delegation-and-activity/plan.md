# Delegation decision support and agent activity history

Two Goals that build on Goal "Rex as an execution runtime" (`plans/rex-execution-runtime`). Written 2026-12-20 from the owner's proposal (`research/owner-proposal.md`), reconciled against the Rex plan, its Decisions and open Issues.

Principles (Decisions D16 to D24 in `plans/rex-execution-runtime/decisions/`):
- Rex is the operational interface: terminals, input, process management, immediate prompts, Rex Mobile (D19).
- Projects is the coordination and record layer: overview, Goals and Issues, accounts and models, reports, evidence and per-attempt history (D20, D21).
- The orchestrator decides the worker; Projects gives evidence and alternatives, never a verdict (D16). Estimates never refuse a launch (D17, extends D12). Decision-support failures never block delegation (D18).
- Unknown is not idle. A quiet terminal is not a state.
- One answer per agent question (D22).

State: parked as Goals and Issues. Each phase gets a full Brief before its first worker starts; nothing launches from this plan yet. The Rex hardening Issues (PROJ-1023 to PROJ-1025) and Phase 5b (PROJ-995) finish first.

## Reconciliation with existing work

| Proposal item | Outcome |
| --- | --- |
| 5.6 Idempotent launch, one worker per attempt | Extends PROJ-1023 (no second launch journal) |
| A06 Unified CLI, MCP and SDK results, `prepared` vs `running` | Extends PROJ-1025 |
| B02 Rex program status in Live View | Display part stays in PROJ-997; fact normalization is its own Issue below |
| A03 Usage freshness and collector health | PROJ-1004 (done) covers failing readers; the remaining gap (evidence shape without verdicts, last provider failure) is its own Issue |
| B10 Attention without duplicating Rex | Issue below, coordinated with Goal "Agent questions and replies from Projects" |
| Execution intelligence metrics | Goal "Projects AI observability" |
| Section 12 code review | Done 2026-12-20: Codex web review of #468, #475, #476; #476 fixed and merged; Rex findings filed as PROJ-1023 to PROJ-1025 |
| Deferred (section 7): router, scheduler, account switching, terminal viewer, streaming, messaging, separate inbox, auto stall recovery | Not built (D17, D19) |

## Goal: Delegation decision support for orchestrators

Amended (owner, 2026-12-20): only PROJ-1030 waits for usage accuracy (PROJ-1048, D23). Host evidence, dependency conditions and child status are useful on their own and go ahead. PROJ-1026 and PROJ-1027 stay prerequisites for removing the launcher (PROJ-1003).

| Issue | Proposal | Starts after |
| --- | --- | --- |
| PROJ-1026 Delegation parity audit before the launcher is removed | 5.9 | now; blocks PROJ-1003 |
| PROJ-1027 Advisory-only launch checks enforced by types and tests | 5.1, 5.2, section 8 | PROJ-1025 |
| PROJ-1029 Host memory evidence from the operating system | 5.4 | now |
| PROJ-1030 Delegation candidates with evidence and alternatives | 5.5 | PROJ-1028, PROJ-1029, PROJ-1048 (verified usage, D23) |
| PROJ-1031 Dependency conditions beyond process exit | 5.7 | PROJ-1025 |
| PROJ-1032 Child execution status for orchestrators | 5.8 | PROJ-1025 |

PROJ-1032 returns, per child, in one structured response: process state, agent activity, task progress, attention, observation freshness, attempt history, report status and failure evidence, each with source and time.

## Goal: Accurate usage readings for every account

Usage accuracy is a permanent standard (D24), not a one-time cleanup. It gates recommendations only (D23); launching never waits on it (D17, D18).

| Issue | Covers |
| --- | --- |
| PROJ-1044 Claude usage reader failing while the account runs workers | cause, and why it was silent |
| PROJ-1045 One usage projection shared by every surface | page, ring, Fleet, Live View, CLI, MCP read one state |
| PROJ-1046 Canonical provider account identity | one account per provider identity; Codex shown twice |
| PROJ-1047 Installations mapped to provider accounts | installation, machine, auth profile, collector |
| PROJ-1049 Installed eight76 version and collector capabilities in Fleet | rebuild both machines; not-installed vs broken |
| PROJ-1028 Usage evidence without launch verdicts | evidence shape, window expiry as unverified |
| PROJ-1054 Usage collector health and failure diagnostics | last success, attempts, failures, version, capabilities |
| PROJ-1050 Provider-specific allowance contracts | each provider's own dimensions, nothing summed |
| PROJ-1051 Conflicting usage observations reconciled or shown as conflicting | never the favourable number, never averaged |
| PROJ-1052 Provider error classes kept apart from usage readings | quota, rate limit, auth, model, timeout, outage |
| PROJ-1048 Usage accuracy check against each provider | independent observation; acceptance targets; after all of the above |
| PROJ-1055 Usage collector reliability history | after PROJ-1048 |
| PROJ-1053 Usage refresh for one account from the CLI and MCP | extends `eight76 usage snapshot --refresh` |

Priority: PROJ-1044, PROJ-1045, PROJ-1046, PROJ-1047, PROJ-1049 and PROJ-1027 first; then PROJ-1054, PROJ-1050, PROJ-1028, PROJ-1051, PROJ-1052; then PROJ-1048; then PROJ-1055 and PROJ-1053.

## Goal: Agent activity history in Projects

Independent of usage accuracy.

| Issue | Proposal | Starts after |
| --- | --- | --- |
| PROJ-1033 Rex native capabilities audit (Mobile, CLI, server API, program status protocol, notifications, interaction events) | 6.1 | now; gates the rest |
| PROJ-1034 Rex program status normalized into activity facts | 6.2, 6.3 | PROJ-1033 |
| PROJ-1035 Harness activity adapters for Claude, Codex and OpenCode | 6.4 | PROJ-1034 |
| PROJ-1036 Activity freshness and attempt isolation | 6.5 | PROJ-1034; PROJ-995 |
| PROJ-1037 Durable activity transitions in the Rex forwarder | 6.3, section 9 | PROJ-1034 |
| PROJ-1038 Harness task lists as execution tasks | 6.6 | audit of existing TODO ingestion |
| PROJ-1039 Task progress per worker in Live View | 6.6, 6.8 | PROJ-1038; PROJ-997 |
| PROJ-1040 Execution timeline for each attempt | 6.7 | PROJ-1037 |
| PROJ-1041 Open a worker in Rex from Projects | 6.8 | PROJ-1033 |
| PROJ-1042 Agent attention recorded without duplicating Rex | 6.9 | PROJ-1033 |

Every activity Brief must specify:
- **Event identity:** a stable id per event (source, execution, attempt, native id or sequence) used to deduplicate.
- **Source precedence:** the table in proposal 6.5; a lower source never overrides a higher one for the same attempt.
- **Attempt isolation:** every event carries its attempt; a late event from an older attempt is stored on that attempt and never changes the current one.
- **Durable significant events:** starts, exits, restarts, transitions, questions, approvals and their observed resolution survive an API outage; only repeated progress is coalesced.
- **Retention after the Rex block closes:** the record outlives the block; nothing reads Rex to show history.
- **Explicit unknown states:** no source means unknown, never idle; a quiet terminal changes nothing.
- **Evidence only:** a worker resuming activity does not mean its question was answered; record only what an event shows.

## Sequencing

1. Rex hardening (PROJ-1023 to PROJ-1025) and Phase 5b (PROJ-995).
2. Parity audit, advisory-only checks, usage and host evidence, Rex Mobile audit: they address the failure that motivated Rex and decide the scope of the rest.
3. Candidates, dependency conditions, parent and child status; activity facts, adapters, attempt isolation.
4. Durable transitions, tasks, Live View progress, timeline, open-in-Rex, attention (scope from the Rex Mobile audit).

## Verification

Section 8 of the proposal is the regression list; the advisory-only rows are mandatory before PROJ-1003 removes the launcher. Manual checks on powerhouse and hz-main use synthetic processes first; a production Rex server holding real workers is never restarted to test recovery.
