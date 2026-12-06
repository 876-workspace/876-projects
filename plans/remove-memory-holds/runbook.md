# Runbook: Remove the memory holds

Worktree `/root/wt/remove-memory-holds`, branch `fix/remove-memory-holds`, from `origin/main` `9a8482b47`.

| Phase | Issue | Brief | Worker | Status |
| --- | --- | --- | --- | --- |
| 1 Remove the memory holds from launch and heavy admission | PROJ-336 | 01 | Codex `gpt-6.2-sol` medium | Not started |

After the phase: review the full diff, run the scoped tests, commit, push, open the PR, merge, rebuild the installed CLI in `/root/wt/agent-tools-main` (`agent-tools:build`), restart the daemon on both machines, update the Goal's success measure and the fleet rules text, then finalize.
