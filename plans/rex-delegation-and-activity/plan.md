# Delegation decision support and agent activity history

Two Goals that build on Goal "Rex as an execution runtime" (`plans/rex-execution-runtime`). Written 2026-12-20 from the owner's proposal (`research/owner-proposal.md`), reconciled against the Rex plan, its Decisions and open Issues.

Principles (Decisions D16 to D22 in `plans/rex-execution-runtime/decisions/`):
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

On hold (owner, 2026-12-20): approved only after Goal "Accurate usage readings for every account" is done. PROJ-1029 to PROJ-1032 wait for its accuracy check (PROJ-1048). PROJ-1028 moved to that Goal. PROJ-1026 and PROJ-1027 go ahead: they gate the launcher removal and stop estimates refusing work.

Accuracy Goal Issues: PROJ-1044 Claude reader failing while the account runs workers; PROJ-1045 failed and old readings shown as a current percent; PROJ-1046 Codex listed twice; PROJ-1047 opencode installs unlinked; PROJ-1048 accuracy check against each provider; PROJ-1049 installed eight76 rebuilt with the gateway reader; PROJ-1028 usage evidence without verdicts.

| Issue | Proposal | Starts after |
| --- | --- | --- |
| Delegation parity audit before the launcher is removed | 5.9 | now; blocks PROJ-1003 |
| Advisory-only launch checks enforced by types and tests | 5.1, 5.2, section 8 | PROJ-1025 |
| Usage evidence without launch verdicts | 5.3 | now |
| Host memory evidence from the operating system | 5.4 | now |
| Delegation candidates with evidence and alternatives | 5.5 | usage and host evidence |
| Dependency conditions beyond process exit | 5.7 | PROJ-1025 |
| Parent and child delegation status | 5.8 | PROJ-1025 |

## Goal: Agent activity history in Projects

| Issue | Proposal | Starts after |
| --- | --- | --- |
| Rex Mobile and native interaction audit | 6.1 | now (gate for the attention, timeline-resolution and open-in-Rex Issues) |
| Rex program status normalized into activity facts | 6.2, 6.3 | Rex Mobile audit |
| Harness activity adapters for Claude, Codex and OpenCode | 6.4 | activity facts |
| Activity freshness and attempt isolation | 6.5 | activity facts; PROJ-995 |
| Durable activity transitions in the Rex forwarder | 6.3, section 9 | activity facts |
| Harness task lists as execution tasks | 6.6 | audit of existing TODO ingestion |
| Task progress per worker in Live View | 6.6, 6.8 | execution tasks; PROJ-997 |
| Execution timeline for each attempt | 6.7 | durable transitions |
| Open a worker in Rex from Projects | 6.8 | Rex Mobile audit |
| Agent attention recorded without duplicating Rex | 6.9 | Rex Mobile audit |

## Sequencing

1. Rex hardening (PROJ-1023 to PROJ-1025) and Phase 5b (PROJ-995).
2. Parity audit, advisory-only checks, usage and host evidence, Rex Mobile audit: they address the failure that motivated Rex and decide the scope of the rest.
3. Candidates, dependency conditions, parent and child status; activity facts, adapters, attempt isolation.
4. Durable transitions, tasks, Live View progress, timeline, open-in-Rex, attention (scope from the Rex Mobile audit).

## Verification

Section 8 of the proposal is the regression list; the advisory-only rows are mandatory before PROJ-1003 removes the launcher. Manual checks on powerhouse and hz-main use synthetic processes first; a production Rex server holding real workers is never restarted to test recovery.
