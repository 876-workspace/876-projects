# Fix PROJ-190

## Objective
Fix the issue(s) below in /root/projects/876-projects. Search for the existing owner before adding code; no compatibility shims.

## Issue

### The daemon ignores a changed worker limit and loses queued tasks on restart

**Observed 2026-11-28 on hz-main:** writing `{"maxWorkers":3}` to `~/.876/machine.json` had no effect. `eight76 daemon status` kept reporting `workers 2 of 2`, and a new `eight76 run` was queued with "this machine allows 2". The limit is read only at daemon startup (`cli/src/daemon/index.ts:492`, `machine.ts:131`). Applying it took `eight76 daemon stop` (which used SIGKILL) and `start`.

**Restart loses the queue:** running workers survived the restart, but the queued task agex_01a222e93478710884990a8668de3ce5 was marked `lost`, and 876 wrote a report for it because the worker had none. Relaunching the same Brief started it at once.

**Also:** `eight76 run` goes through the same daemon queue, with no documented way to start a worker outside the limit.

**Expected:** the daemon re-reads machine.json when it changes, or there's an `eight76 daemon reload` or `eight76 fleet set-workers <n>` command. A restart keeps queued tasks. Queued tasks start as soon as a slot frees. The way to set the limit is documented.

**Proof:** tests that change maxWorkers while the daemon runs, and that restart the daemon with a queued task, which then starts within seconds.

(PROJ-190)

## Constraints
- 7 GB host: run every test or typecheck through `eight76 heavy --class test -- … --maxWorkers=1`, scoped to the files you touch. No full suites, no full sdk tsc.
- Don't commit or switch branches. Leave `plans/software-understanding/` alone. Stay within this issue.

## Verification
Add or update tests that fail before the fix and pass after. Record exact commands and counts.

## Deliverables
Report at `plans/issue-fixes/reports/PROJ-190.md` using the Report template in `.agents/rules/projects/templates.md`. Then exit.
