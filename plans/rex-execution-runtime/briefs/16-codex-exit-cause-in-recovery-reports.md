# Codex exit cause in recovery reports

Issue: PROJ-1012
Repository: 876-workspace/876-projects, branch `fix/codex-exit-cause` from `origin/main`. Do not commit.

## Objective

Two things, in order:

1. **Find why `codex-deepseek-flash` launches exit 1 under eight76 on powerhouse.** Five launches on 2026-12-19 (executions agex_01a28fd5bfd97715831e929bc2247f33, agex_01a28fd8820a7646813fd03388d3e1f1 and earlier) exited with code 1 in seconds. The same model runs fine by hand: `CODEX_HOME=/root/.codex-deepseek codex exec --model deepseek/deepseek-v4.1-flash --dangerously-bypass-approvals-and-sandbox -` (config in `/root/.codex-deepseek/config.toml`: provider `vercel-ai-gateway`, bearer token inline; MCP server `876-projects`). The eight76 profile is `codex-deepseek-flash` in `/root/.876/profiles.json`, account `deepseek`, instance `codex-deepseek` in `/root/.876/accounts.json` with `configDir /root/.codex-deepseek`. You may read those executions' run logs under `/root/.876/daemon/runs/` and the journal for `eight76-worker-agex_...` scopes. Compare the launcher's exact command and environment (`cli/src/harnesses/command.ts`, `cli/src/daemon/delegations.ts`, the codex launch profile, `headlessInstallEnv`) with the working hand command. Fix the cause in our code if it is ours (for example the config directory or env not applied for a non-default Codex instance, an extra flag Codex rejects, a model-name check). If the cause is local config, say exactly what to change; do not edit files under /root/.876 or /root/.codex*.
2. **Make recovery reports carry the harness error.** The synthetic recovery report for a Codex worker that exits non-zero reads "exited with code 1: Harness output stays on the machine; live capture sends metadata only." Find where the report is built (search `Recovery report (synthetic)` and `Harness output stays on the machine`). For an early non-zero exit, include the harness's own last error lines (at most 5 lines, 500 characters, secrets redacted with the existing redaction helper), as it already does for model and config errors. Keep the rule that full output stays on the machine.

## Checks

Vitest next to each changed file, run only those files; `npx tsc --noEmit -p .` in each package touched. Then launch one `codex-deepseek-flash` worker with a one-line task (`eight76 delegate --task "Reply OK and stop" --profile codex-deepseek-flash --machine powerhouse`) using your built CLI if the cause was in our code, and record whether it ran.

## Report

`plans/rex-execution-runtime/reports/16-codex-exit-cause-in-recovery-reports.md` in your worktree: the exit cause with evidence, the fix, check output.
