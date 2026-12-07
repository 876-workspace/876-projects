# Automatic assignee for Issues worked by agents

Project: PROJ
Issue: PROJ-659
Goal: Workflow automation in Projects

Owner, 2026-12-06: the server assigns an unassigned Issue to the person an agent works for, so agents never set the assignee themselves. No deploy yet; this merges in its own pull request and ships in the single deploy the owner is still collecting changes for.

## Summary

Agents move Issues to In progress and finish them, and the Issues stay unassigned. The server sets the assignee in the same write as the status change, using the person who started the Run or session, and records one history event that names the reason.

## Decisions

- D01: the person who gets assigned (the Run initiator, then the token owner).
- D02: when the rule fires and when it never fires.

## Phases

| Phase | Brief |
| --- | --- |
| 1 Automatic assignee on status change and Run start | 01 |

## Out of scope

The per-user git auto-assign preference, assigning Issues when a person edits in the web app, and backfilling existing Done Issues (a follow-up Issue after review).

## Checks

Scoped API tests for the issues module and the delivery module. One typecheck of the API at the end. No deploy.
