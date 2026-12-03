# Runbook

Worktree: /root/wt/delegation-service, branch feat/delegation-service-defaults.
Workers run on hz-main, at most two at once. Check `eight76 fleet board`, `eight76 fleet status` and
`fleet-reap` before each launch.

| Phase | Brief | Issue | Worker | Starts after | Status |
| --- | --- | --- | --- | --- | --- |
| Phase 1 | 01-short-delegate-command, then 08 | PROJ-285 | Codex sol medium; else claude3 Sonnet medium; else orchestrator Sonnet sub-agent | plan import | partial: Codex out of quota 19:13 UTC 2026-12-03; continue with Brief 08 |
| Phase 2 | 02-launch-holds-and-calling-session | PROJ-282 | Codex, high-end model, medium effort | Phase 1 reviewed | ready |
| Phase 3 | 03-one-fleet-account-per-subscription, then 09 | PROJ-284 | claude3 Sonnet medium; else Codex sol medium; else orchestrator Sonnet sub-agent | plan import | partial: claude3 out of quota about 19:25 UTC; continue with Brief 09 |
| Phase 4 | 04-harness-failure-messages | PROJ-286 | Claude Sonnet, medium effort | Phase 3 reviewed | ready |
| Phase 5 | 05-launch-confirmation | PROJ-283 | Claude Sonnet, medium effort | Phase 2 reviewed | ready |
| Phase 7 | 07-claude-sub-agent-sessions | PROJ-287 | Claude Sonnet, medium effort | Phase 1 or 3 finished (first launch stopped at 19:10 UTC: memory fell to 269 MB with three workers) | ready |
| Phase 6 | 06-documentation | PROJ-281 | Gemini Hydrogen, or Claude Sonnet low effort | Phases 5 and 7 merged | ready |

The orchestrator reviews each full diff, commits per phase, and opens one pull request after Phase 5.

## Handoff, 2026-12-03 evening

- All quotas out: Codex resets about 22:45 local, claude3 in about 2 hours, claude (orchestrator) at 14%.
- Uncommitted worktree holds partial Phase 1 and Phase 3 edits plus one orchestrator edit (`src/design-system/theme/tokens.css`, phone dock lowered; see keepalive plan Brief 07). Nothing is committed or reviewed.
- Next session: run `eight76 fleet board` and `fleet-reap`, launch Brief 08 on Codex and Brief 09 on claude3 (at most two workers on hz-main), review both full diffs, commit per phase, then Phases 7, 2, 4, 5, 6 here; then `plans/keepalive-and-organization-views` (Phase 4 there is independent) and `plans/fleet-setup`.
- Order of workers (owner): Codex first, then claude3, then the orchestrator's own sub-agents.
- Owner actions: `eight76 accounts disable agy` and `agy4` (lapsed) once Brief 09 lands.
