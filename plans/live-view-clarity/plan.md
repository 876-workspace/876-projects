# The live view shows what is really running, briefly

Project: PROJ
Issue: PROJ-193
Goal: The owner can understand and steer what agents build

## Current behavior

Audit of 2026-11-28, comparing processes on hz-main and foxy-boxy with the live view:
- Daemon workers match the live view. Orchestrators don't. Five Remote Control Claude sessions, one of them running a production deploy, were not shown. The PROJ-132 orchestrator showed "running" for 14 hours after its last worker ended, because its pid was the shared `claude rc` host.
- Access requests from ended workers stay `pending` forever and can't be granted or denied (`delivery.repository.ts` decideAccessRequest returns not-found and leaves the row pending; `agent-session.service.ts` attaches every pending row).
- Claude sessions show no to-dos: `nativeTaskSync=false` on PROJ, claude2's PostToolUse matcher names a retired tool, and statuses passed to `projects_session start` are saved as pending.
- The card is wordy: stage track, milestone pills, an "Observed" pill row, "Last activity / Source" row, "4 agents running · 13 done · 13 earlier attempts", tokens, "Waiting for the next prompt" on orchestrators, "Unknown harness / Not observable / Managed" on queued workers. The card title is the session title, not the Goal.

## Phases

### Phase 1
Access requests from ended workers expire and never show on a card (PROJ-193). Neon (agy1-neon). In flight.

### Phase 2
The live card is short: Goal title, Live + run duration at the top, sync time and activity in a footer, pills and token counts moved into details, queued rows read "Queued" (PROJ-196). Opus medium (claude2-opus-medium), started only after Phase 1 is reviewed, on the same branch.

### Phase 3
Review both diffs, commit, PR, merge, redeploy Projects Cloud on hostbox, rebuild local MCP on both machines, check the live view on a phone width.

### Phase 4 (later, not in this delivery)
- PROJ-194: Remote Control sessions record their own pid and native session, appear from their first prompt, and go idle when they are idle.
- PROJ-195: Claude to-do lists sync (task sync on by default, current hook matchers, start keeps task statuses).
- PROJ-197: queued workers carry harness, model, readable title and Goal; Runs follow their Issue's Goal; orchestrators set a Goal on start.
Each gets its own Brief, one worker at a time, Codex Sol first.

### Phase 5
Progressive Docs written by Gemini from the merged code and published to 876 Projects (live view and access requests pages).

## Decisions

- D1: Stale access requests are hidden by a read-time filter and expired on execution end. No data migration or backfill.
- D2: A card's top-right time is run duration from the lead execution's start, and the footer shows last sync. Data provenance (Observed / Hooks / Stream / Transcript) lives only in a tooltip.
- D3: An orchestrator's card title is its Goal's name, falling back to the session title.
- D4: One worker at a time on this delivery (owner, 2026-11-28), because other major work is running on the fleet.

## Proof

Full diff review of every worker, presence and access-request tests, typecheck, screenshots at 390px and 1280px, then the live view checked on production after deploy: no stale access-request box, PROJ-188 card titled with its Goal.
