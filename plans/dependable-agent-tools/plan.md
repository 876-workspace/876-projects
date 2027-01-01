---
title: Dependable agent tools
---
Base: `main` at `5cfd65ee8` (2026-12-30).
Integration branch: `feature/dependable-agent-tools`
Goal: `dependable-agent-tools`. Plan Issue: PROJ-1545

## Summary

Orchestrators meet the same errors in nearly every session with 876 Projects. The transcripts of 28 to 31 December 2026 hold 1,738 calls to the tools and the command line, and 146 of them were refused. This plan removes the causes: a session that belongs to another chat, a limit on workers that nobody wants, calls refused although their meaning is clear, launches that cannot reach another machine, failures without a reason, and a record check that asks for something it cannot accept. It also folds finished agents away in the live view, because an orchestrator may now manage any number of them.

## Current evidence

| Refusal | Count in four days | Cause | Phase |
| --- | --- | --- | --- |
| "876 record standard not met" | 48 | The check is a script on the machine with rules of its own. The tool help and the examples do not name them. | 6 |
| "This agent session has ended" | 18 | A final report ends the session, then the agent's own last call fails | 3 |
| "use your bound session to create a child" | 16 | Two chats share one entry in the process registry, and the text explains nothing | 2, 3 |
| `ref: expected a valid value` | 6 | `ref` of a create is dropped | 3 |
| `stage: accepted values: planning, implementing` | 6 | The schema offers six stages, `start` takes two | 3 |
| `tasks` not used by `end`, `workflow` for `name` | 8 | Strict field lists | 3 |
| "20 workers at once" | 3 or more, each for hours | A preference with 20 as default and highest value, which counts canceled sessions | 1 |
| "Request the recipe on the target machine." | every try | `delegate` never reaches the code for another machine | 4 |
| `startup-failed: exit status 1` | every failed start | Worker output is only read over TCP, and Rex listens on a Unix socket | 5 |

## Decisions

- [No limit on the workers of an orchestrator](decisions/D01-no-limit-on-the-workers-of-an-orchestrator.md)
- [Calls with one meaning run](decisions/D02-calls-with-one-meaning-run.md)
- [One owner of the record rules](decisions/D03-one-owner-of-the-record-rules.md)

## Phases

| Phase | Name | Issue | Needs | Brief |
| --- | --- | --- | --- | --- |
| 1 | Launches without a limit on workers | PROJ-1544 | none | briefs/01-launches-without-a-limit-on-workers.md |
| 2 | Own session for every chat and sub-agent | PROJ-1543, PROJ-1542, PROJ-1536 | none | briefs/02-own-session-for-every-chat-and-sub-agent.md |
| 3 | Tool calls with one meaning | PROJ-1546 | none | briefs/03-tool-calls-with-one-meaning.md |
| 4 | Launches on another machine | PROJ-1506 | none | briefs/04-launches-on-another-machine.md |
| 5 | Reasons for failed workers | PROJ-1500 | none | briefs/05-reasons-for-failed-workers.md |
| 6 | Record check and to-do reminder in the repository | PROJ-1481, PROJ-1535, PROJ-1532, PROJ-1548 | none | briefs/06-record-check-and-to-do-reminder.md |
| 7 | Finished agents folded away | PROJ-1547 | none | briefs/07-finished-agents-folded-away.md |

All seven start at once. `guidance/duet-tasks.md` names the files that two phases touch.

## Out of scope

- The repeated data in `projects_context` (PROJ-1358) and in the context of a session without an Issue (PROJ-1531).
- A check that a session has read the writing guide (PROJ-1541).
- A refusal before the launch when an account has no credit (PROJ-1518). Phase 5 only shows the reason.

## Risks and open questions

- Phase 2 decides which session a process belongs to. A mistake there lets one chat write to the session of another, which is the defect itself. Its Brief lists the cases.
- Phase 3 may never let a call reach a session of somebody else. The checks of ownership stay as they are.
- The API must be live before the new tools: `start` sends stages that the present API refuses.

## Verification

1. The changed tests, the database tests named in the Briefs and the typecheck of each changed package pass.
2. On both machines, after the release: two chats of one remote-control server show their own session, a launch from one machine starts on the other, and a worker with a model its account lacks names that model as the reason.
3. An orchestrator with more than 20 canceled and finished workers launches another.
4. The count of refused calls of one full day, by the same script as before, is under 2 in 100.
