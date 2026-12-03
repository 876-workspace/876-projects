# Runbook

Worktree: /root/wt/delegation-service, branch feat/delegation-service-defaults. Starts after the
delegation-service plan's workers free memory on hz-main.

| Phase | Brief | Issue | Worker | Starts after | Status |
| --- | --- | --- | --- | --- | --- |
| Phase 1 | 01-machine-and-harness-installation-records | PROJ-291 | Codex, high-end model, medium effort | delegation-service Phase 2 reviewed | ready |
| Phase 2 | 02-setup-discovery-run | PROJ-292 | Claude Sonnet, medium effort | Phase 1 reviewed | ready |
| Phase 3 | 03-harness-checks | PROJ-293 | Claude Sonnet, medium effort | Phase 2 and delegation-service Phase 5 reviewed | ready |
| Phase 4 | 04-setup-skill | PROJ-294 | Claude Sonnet, low effort | Phase 3 reviewed | ready |
| Phase 5 | 05-documentation | PROJ-288 | Gemini Hydrogen, or Claude Sonnet low effort | Phase 4 merged | ready |
