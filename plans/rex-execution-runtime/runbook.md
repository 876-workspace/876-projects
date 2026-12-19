# Runbook

Branch: `plan/rex-execution-runtime` on 876-workspace/876-projects (base `39e4415`). Phase branches start from it and open pull requests into it; one pull request to `main` when Phase 5 is reviewed. Phase 6 and 8 change no code. Phase 7 branches from `main` after the adaptive layer merges.
Before each launch: `eight76 fleet board`, `eight76 fleet status`, `fleet-reap`. Checks run on powerhouse.
Workers: Codex Sol medium first; Gemini Neon next; Claude only as Sonnet when both are out. Claude Duet may take a whole phase from GitHub (git only, no Projects access): give it the Brief path and this branch.

| Phase | Brief | Issue | Worker | Starts after | Status |
| --- | --- | --- | --- | --- | --- |
| Phase 1 | 01-rex-behaviour-trial | PROJ-991 | Codex Sol medium on powerhouse, or Duet with ssh | now | ready; Rex 1.0.1 installed on powerhouse 2026-12-19 |
| Phase 2 | 02-rex-runtime-source | PROJ-992 | Codex Sol medium, or Duet | now (parallel with Phase 1) | ready |
| Phase 3 | 03-read-only-rex-observer | PROJ-993 | Codex Sol high | Phases 1 and 2 reviewed | waiting |
| Phase 4 | 04-workers-in-rex-blocks | PROJ-994 | Codex Sol high | Phase 3 merged into the plan branch; PROJ-999 merged | waiting |
| Phase 5 | 05-rex-worker-recovery | PROJ-995 | Codex Sol high | Phase 4 | waiting; D07 open |
| Phase 6 | 06-rex-on-our-fleet | PROJ-996 | orchestrator | Phase 5 merged to main and deployed CLI rebuilt; PROJ-976 merged | waiting |
| Phase 7 | 07-live-view-process-and-activity | PROJ-997 | Codex Sol medium (functional), owner for design | Phase 3; adaptive layer (PROJ-902) and PROJ-822 merged | waiting |
| Phase 8 | 08-rex-runtime-documentation | PROJ-998 | Gemini Hydrogen or free model | Phase 6; docs publications merged | waiting |

## Related Issues outside the plan

| Issue | Relation |
| --- | --- |
| PROJ-999 | Must merge before Phase 4 |
| PROJ-976 | Must merge before Phase 6 |
| PROJ-109, PROJ-112 | Read by Phase 5; may be closed by it |
| PROJ-1000, PROJ-1001 | Found while planning; independent |
