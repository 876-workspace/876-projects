# Move our delegated workers onto Rex launch profiles

Issue: PROJ-996
Machines: powerhouse and hz-main. Repository: only local launch profile config (`~/.876/`) and the plan's `reports/`. Code changes found necessary become new Issues, not edits here.
Decisions: D08, D09, D11.
Prerequisites: Phases 4 and 5 merged and eight76 rebuilt on both machines (`pnpm agent-tools:build`). PROJ-976 merged.

## Objective

Run real delegated work through Rex on both machines and decide, from numbers, whether Rex becomes our default runtime.

## Steps

1. hz-main: check `df -h /` and memory; install Rex the same way as powerhouse (`sh install.sh --tarball` after reading the script, then `rex server install`). Record the version; it must be in the supported range (D11).
2. Both machines: `eight76 doctor` shows Rex detected and supported.
3. Add Rex launch profiles next to the existing ones for the harnesses we use (Codex Sol, Claude Sonnet, Gemini Neon, opencode): same harness, model, account and effort; `runtime: 'rex'`. Keep the process profiles.
4. For two weeks, orchestrators pick the Rex profile for every other launch. Note the profile in each Brief's runbook row.
5. Collect, per runtime: launches, false `startup_failed`, missed exits, false running states, orphaned processes, time from exit to finalize, OOM kills. Sources: `eight76 fleet board`, session records, `~/.876/daemon/journal.jsonl` event counts. No transcript or run log reading.
6. Report with the table and a recommendation. If the Goal's success measures hold, switch the default profiles to Rex on both machines and record that as a Decision update; otherwise keep process and file Issues for each failure class.

## Report

The comparison table, the recommendation, and the list of new Issues filed.
