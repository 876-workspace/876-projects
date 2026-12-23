# Handoffs to cloud agents

Project: PROJ
Issue: PROJ-1181
Goal: Work handed to cloud agents

## Summary

Phases are planned in 876 and then built by cloud agents, such as Claude Duet, that cannot run `eight76` or the MCP server. The planning session ends and Projects shows nobody on the work until a pull request is recorded by hand (`recordExternalExecution`, `apps/api/src/modules/delivery/delivery.execution-service.ts:485`).

This plan adds a **handoff**: a record of which Briefs a cloud agent holds, with a short-lived key. The agent uses the key with plain `curl` to read its Briefs and report start, progress, blocked and finished. The live view shows handoffs in their own group.

What was tested on 2026-12-22 from a Claude Duet session: once `876-projects-api.eight76.workers.dev` was added to its allowed domains, `GET /health` answered 200 and a `POST` with a JSON body reached the API. The setting applied to the running session. It found no place to store a key outside the chat, and the owner accepted keeping the key there.

```
orchestrator ── creates handoff ──> Projects ── prompt with key ──> cloud agent
                                       ^                                │
                                       └── start, update, blocked, finish (curl)
live view <── state, last message, time since last update ── Projects
```

## Decisions

- [Connection for cloud agents](decisions/D01-connection-for-cloud-agents.md)
- [Shape of a handoff](decisions/D02-shape-of-a-handoff.md)
- [Limits of the progress key](decisions/D03-limits-of-the-progress-key.md)
- [State changes a cloud agent can make](decisions/D04-state-changes-by-a-cloud-agent.md)
- [Sessions of cloud agents](decisions/D05-sessions-of-cloud-agents.md)
- [Silence from a cloud agent](decisions/D06-silence-from-a-cloud-agent.md)

## Phases

| Phase | Name | Issue | Brief |
| --- | --- | --- | --- |
| 1 | Handoff records and progress keys | PROJ-1181 | briefs/01-handoff-records-and-progress-keys.md |
| 2 | Progress API for cloud agents | PROJ-1182 | briefs/02-progress-api-for-cloud-agents.md |
| 3 | Handoff commands and prompt | PROJ-1183 | briefs/03-handoff-commands-and-prompt.md |
| 4 | Cloud agent work in the live view | PROJ-1184 | briefs/04-cloud-agent-work-in-the-live-view.md |
| 5 | Cloud agent handoff guide | PROJ-1185 | briefs/05-cloud-agent-handoff-guide.md |

Phase 2 needs phase 1. Phases 3 and 4 need phase 2. Phase 5 is written after the deploy.

## Risks

- **The key is in a chat.** Anyone who can read that chat can post progress on those Briefs until the key expires or is revoked. The key can do nothing else (D03).
- **The agent forgets to report.** The prompt puts a command at every step, and the live view shows the time since the last update (D06).
- **A new unauthenticated route prefix.** `/handoff` sits outside service authentication. Phase 2 tests every route without a key, with a wrong, expired and revoked key, and with another handoff's Brief.
- **Cleanup jobs.** They end sessions that are quiet for 15 minutes or an hour. Phase 2 excludes these sessions and tests each job.
- **Other agents' networks.** Only Claude Duet's was tested. Codex cloud may not reach the API; a handoff without a key covers that.

## Verification

- Each phase runs only the test files its Brief names, plus the typecheck of the packages it touches.
- The full typecheck runs once on the integration branch before the main pull request.
- After the deploy, a real cloud agent runs one small handoff from start to end, and every state is read back in the live view.
