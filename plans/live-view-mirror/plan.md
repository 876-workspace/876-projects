---
title: Live view that matches the agent tools
---
Base: `main` at `16cdf90f9` (2027-01-02).
Integration branch: `feature/PROJ-1807-live-view-mirror`
Goal: `live-view-matches-the-tools`. Plan Issue: PROJ-1807

## Summary

On 2 January 2027 the card of an orchestrator showed 3 of 24 to-dos, a finished Issue and an activity of 16 hours before. The machine held the right list all the time. The server refused each update, because a launch had moved the session to a Run without a person, and no part of the system said so.

The plans of December repaired single events: a to-do change goes out as one hook call, and a lost call stays lost. This plan replaces that. The agent service on each machine reads the record that the tool itself keeps, compares it with what the server last confirmed, and sends it until both are equal. The server keeps the time of each confirmation, and a card without a recent one says that it is out of date. A test with real tools stops a release when the two differ.

`research/01-gaps-from-the-tool-to-the-card.md` lists every gap with its evidence. `research/02-where-each-tool-keeps-its-list.md` has the sources.

## Decisions

- [The record of the tool is the truth](decisions/D01-the-record-of-the-tool-is-the-truth.md)
- [Person of a session](decisions/D02-person-of-a-session.md)
- [One sender for each list](decisions/D03-one-sender-for-each-list.md)
- [Issue of an orchestrator](decisions/D04-issue-of-an-orchestrator.md)
- [Time after which a card is out of date](decisions/D05-time-after-which-a-card-is-out-of-date.md)
- [Early release of the first phase](decisions/D06-early-release-of-the-first-phase.md)
- [Requests of the mirror](decisions/D07-requests-of-the-mirror.md)
- [Two releases and the part for Duet](decisions/D08-two-releases-and-the-part-for-duet.md)

## Phases

| Phase | Name | Issues | Needs | Brief |
| --- | --- | --- | --- | --- |
| 1 | Person and Issue of a session | PROJ-1710, PROJ-1803, PROJ-1809, PROJ-1511 | none | briefs/01-person-and-issue-of-a-session.md |
| 1a | Person named by the tools of a machine | PROJ-1710 | none | briefs/01a-person-named-by-the-tools-of-a-machine.md |
| 1b | Person of a chat that starts by itself | PROJ-1710 | 1 | briefs/01b-person-of-a-chat-that-starts-by-itself.md |
| 2 | State reported and confirmed by the machine | PROJ-1820, PROJ-1808, PROJ-1810, PROJ-1811 | 1 | briefs/02-state-reported-and-confirmed-by-the-machine.md |
| 3 | Mirror of Claude Code in the agent service | PROJ-1805, PROJ-1813, PROJ-1801 | 2 | briefs/03-mirror-of-claude-code-in-the-agent-service.md |
| 3a | Shared to-do rules and the reader of Claude Code | PROJ-1805 | none | briefs/03a-shared-to-do-rules-and-the-reader-of-claude-code.md |
| 4 | Hooks as a reminder and failures that are seen | PROJ-1812, PROJ-1802, PROJ-1817, PROJ-1818, PROJ-1819, PROJ-1804 | 3 | briefs/04-hooks-as-a-reminder-and-failures-that-are-seen.md |
| 5 | Lists of Codex, Grok, opencode and Antigravity | PROJ-1814, PROJ-1664, PROJ-1815, PROJ-1816, PROJ-1540 | 3 | briefs/05-lists-of-codex-grok-opencode-and-antigravity.md |
| 6 | Out of date mark in every view | PROJ-1806 | 2 | briefs/06-out-of-date-mark-in-every-view.md |
| 7 | Comparison with real tools before a release | PROJ-1821 | 4, 5, 7a | briefs/07-comparison-with-real-tools-before-a-release.md |
| 7a | Command that compares a machine with the live view | PROJ-1830 | 3, 6 | briefs/07a-command-that-compares-a-machine-with-the-live-view.md |
| 8 | Guide to agent state | PROJ-1822 | 7 | briefs/08-guide-to-agent-state.md |

Phases 2, 3, 6 and 7a are released first. Duet builds 4, 5, 7 and 8 after that (D08).

Phase 6 can run beside Phase 3. Phases 4 and 5 can run side by side: 4 owns `cli/src/integration` and `mcp/src`, 5 owns `cli/src/daemon/mirror/sources` and the setup of the tools. At most three workers run at a time.

## Out of scope

- A new look of the live view. Phase 6 uses components that exist, and the owner sees pictures before the merge.
- Agents that run in the cloud of a provider.
- Claims (PROJ-1508), one chat with several Goals (PROJ-1502), the end of idle orchestrators (PROJ-1455), launches that never started (PROJ-1622).
- The reminder to workers that keep no list at all (PROJ-1626). A mirror cannot show a list that an agent does not write.
- The owner of a claim that a header can set (PROJ-1692). Phase 1 does not use that header as proof.

## Risks

- The tools do not promise the form of their files. Each reader therefore tells "no list" from "cannot be read", an unreadable file never clears a list, and Phase 7 notices a changed form.
- Phase 1 changes who may act for a session. Its Brief lists the cases that must stay refused, and the review tries them with two accounts.
- Phase 3 reads files on a small machine every few seconds. It reads only files whose time changed, and the Brief sets limits that the review measures.
- Old tools and the new API run together for some minutes at the release. The runbook holds launches in that time.

## Verification

1. The tests, the database tests with PostgreSQL and the typecheck of each changed package pass.
2. On both machines: `eight76 check live-view` prints no difference for any running session.
3. The steps that broke on 2 January, on live: an orchestrator without an Issue writes a list, launches a worker on an Issue without a Run, and changes its list. The card follows within 30 seconds and does not take the worker's Issue.
4. The agent service is restarted during a session, and then the network is blocked for ten minutes. Both times the lists are equal again within a minute, without a step by the agent.
5. With the service stopped, the card says that it is out of date within three minutes, or follows through the hooks.
6. A worker of each of the five tools shows its steps.
7. Requests and processor time of the Projects API for each open session and hour are not higher than in the week before (D07).
