---
size: medium
---

# Phase 6: Build, install and verify in real harnesses (orchestrator)

Decisions: D07, D08. Needs Phases 4a, 4b, 4c and 5 committed with zero open Defects.

No worker. The orchestrator does all of it, because it needs logged-in harnesses and host files.

## Steps

1. **Whole-repo checks**, one at a time, through `eight76 heavy` so they queue behind other jobs:
   - `eight76 heavy --class test -- pnpm --dir mcp test`
   - `eight76 heavy --class test -- pnpm --dir cli test`
   - `eight76 heavy --class test -- pnpm --dir sdk test`
   - `eight76 heavy --class check -- pnpm typecheck` (root, if it covers all packages; otherwise each package)
   - `pnpm check:instructions`

   Record each as command → result → observed.
2. **Fleet idle.** `eight76 fleet` and `sessions_list` (legacy) or `projects_read resource session` show no running workers on this host. If any are running, wait (memory rule: don't stop running workers). Don't install under a live worker.
3. **Build and install.** `pnpm agent-tools:build`, then `scripts/agent-tools/install.sh`. Confirm `/root/.local/bin/876-projects-mcp` no longer sets `PROJECTS_MCP_PROFILE` and `eight76 doctor` shows `tools: 6`.
4. **Host files outside the repo** (orchestrator only):
   - `~/.claude/settings.json`: the PreToolUse matcher becomes `TodoWrite|TaskCreate|TaskUpdate|mcp__.*876.*__projects_session`. Keep `mcp__876-projects__*` in allow. Update the auto-mode description sentence naming `mcp__876-projects__*` tools if it names specific legacy tools.
   - `/tmp/orch/mcp-call.mjs`, if it still exists: switch it to gateway calls, or delete it if unused.
   - Memory files that name legacy tools, for this machine's Claude profile and `claude2`: `briefs-in-876-projects.md` and any other `rg` hit. Rewrite each sequence with §7 names.
   - `eight76 mcp sync` to refresh harness configs if 4c changed what it writes.
5. **Measure** exactly as Phase 0b (Claude Code local `/context`, Codex, agy first-turn tokens; on and off). Write `reports/06-verification.md` with before/after tables and the reduction percentages.
6. **Scenarios**, one each per harness (Claude Code Sonnet high via `eight76 run --harness claude --model sonnet`, Codex `gpt-6.1-terra` medium, agy Hydrogen XHigh), each with a throwaway Issue in a sandbox project (create it first, delete after):
   1. **Worker**: a Brief "add one line to `plans/mcp-tool-surface/reports/scratch.md`" → the worker joins via `projects_context`, edits, runs `docs.check`, reports, ends.
   2. **Orchestrator**: "create a Goal with two Issues and a Brief, delegate it to a Codex worker, wait, read the report". Use `--max-runtime 15m`.
   3. **Read-only**: "what is the status of PROJ-<n> and its blockers?"

   Record per scenario: tool calls, gateway errors and retries, `projects_describe` calls, success, and tokens if the harness shows them. Read only Execution Reports and session state, never logs (memory rule).
7. **Gate.** Plan §2 targets met, or a written exception with evidence. If invalid-input retries exceed 1 per 5 writes on any harness, open a follow-up Brief to improve the summaries or examples (text from you) before Phase 7.

## Done when

`reports/06-verification.md` has observed numbers for every row and the gate is met.
