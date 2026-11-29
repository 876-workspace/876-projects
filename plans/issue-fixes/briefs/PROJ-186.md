# Fix PROJ-186

## Objective
Fix the issue(s) below in /root/projects/876-projects. Search for the existing owner before adding code; no compatibility shims.

## Issue

### eight76 delegate --after starts the child at once instead of waiting

2026-11-28: `eight76 delegate --after agex_75da… --after agex_7a6f… --profile agy3-neon-xhigh` (PROJ-185 Phase 3, agex_548f801cf5e34bc99f07eac119bc3243) launched agy immediately while both predecessors were still connected. Cancelled with eight76 cancel. Expected: the child stays queued until every --after execution ends. Workaround: launch manually after predecessors finish.

(PROJ-186)

### A worker told to start after another worker waits for it

On 2026-11-24, `eight76 delegate --profile agy1-neon --after agex_40f7341558104519bf89a361c493b701` launched agex_96229adb3e114f03ac306dad414a96fd immediately. It was `connected` 28 seconds later while the first worker was still running on the same account. The command returned `status: starting` and no warning. Related: PROJ-111, PROJ-119.

(PROJ-136)

### eight76 delegate ignores --effort and --after

2026-11-28 on hz-main: `eight76 delegate --harness codex --model gpt-6.2-sol --effort high` launched codex with model_reasoning_effort="medium" (seen in ps). `--after <id> --after <id>` did not hold the task: agex_4edf5367 started immediately while both dependencies were running. `eight76 wait <id>` on that task also returned exit 0 with no output while it was still running. Workaround: watched processes directly.

(PROJ-187)

## Constraints
- 7 GB host: run every test or typecheck through `eight76 heavy --class test -- … --maxWorkers=1`, scoped to the files you touch. No full suites, no full sdk tsc.
- Don't commit or switch branches. Leave `plans/software-understanding/` alone. Stay within this issue.

## Verification
Add or update tests that fail before the fix and pass after. Record exact commands and counts.

## Deliverables
Report at `plans/issue-fixes/reports/PROJ-186.md` using the Report template in `.agents/rules/projects/templates.md`. Then exit.
