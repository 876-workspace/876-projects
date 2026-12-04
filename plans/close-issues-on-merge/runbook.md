# Runbook

Worktree: /root/wt/close-on-merge, branch fix/close-issues-on-merge.
hz-main has no free slot; workers run on foxy-boxy. Check `eight76 fleet board`, `eight76 fleet status`
and `fleet-reap` before each launch.

| Phase | Brief | Issue | Worker | Starts after | Status |
| --- | --- | --- | --- | --- | --- |
| Phase 1 | 01-close-out-on-merge, then 01b | PROJ-323 | claude3 Sonnet high; 01b on Codex gpt-6.2-sol medium | plan import | partial: claude3 out of quota about 14:40 UTC, no report; continue with Brief 01b |
| Phase 2 | 02-close-out-documentation | PROJ-323 | Gemini Hydrogen; Gemini weekly quota is out, so claude3 Sonnet high | Phase 1 reviewed | ready |
| Phase 3 | 03-sweep-delivered-issues-and-goals | PROJ-323 | claude3 Sonnet low | owner request 2026-12-04 | ready |
| Phase 4 | 04-real-transition-times-and-review-on-pr-open | PROJ-323 | claude3 Sonnet high | Phase 1 reviewed | ready |
