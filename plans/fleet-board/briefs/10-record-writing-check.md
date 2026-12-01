# Brief 10: reject phase codes and run details in Issue text

Work in `/root/wt/plan-fleet-board` (branch `feature/fleet-board`). Read `AGENTS.md` and the shared handbook rules `.agents/rules/projects/titles.md` and `writing.md` (synced from 876 Projects guidance `projects/titles`, `projects/writing`). Search for an existing title or text check before adding one; extend it.

## Problem
On 2026-11-30 an orchestrator created Issues STO-2..STO-11 whose descriptions were phase labels and run notes: "P10: migrations, backfill, ...", "P4, brief `briefs/P4-...md`. Codex Sol high, systemd unit storage-P4.", and titles that claim outcomes ("... deployed and verified"). The handbook forbids all three, but nothing enforces it, so agents keep doing it.

## Build
1. One shared check in the SDK, used by the API on Issue, Goal and Brief create/update (MCP, REST and plan import all go through it):
   - **Reject** a title or description starting with, or a title containing, a label code: `P\d+`, `M\d+`, `G\d+`, `R-[A-Z]`, `Wave \d+`, a ticket key, bracketed tags, or a type prefix (`Audit:`, `Gap:`...). `OPEN:` on Decisions and "Phase N" in a phase name stay allowed.
   - **Reject** model, harness, account or unit names in Issue and Goal text (Codex, Sol, Sonnet, Opus, claude3, agy, systemd unit, effort levels). They belong in run settings.
   - **Reject** a description that is only a brief path or file pointer.
   - **Warn** (returned in the response, not blocking) on outcome-claim titles: "... deployed and verified", "... works", "... match the code", "... audited".
   - The error is one line naming the rule and the handbook page, e.g. `TITLE_LABEL_CODE: remove "P10:" — see projects/titles`.
2. `eight76 plans import` runs the same check before writing anything and lists every violation in one pass.
3. Update the plan-import and orchestrator guidance (`projects/delivery-lifecycle` source in this repo) to say: an Issue description states the work in plain words; brief path, phase number, model and unit go in the Run and Brief, never the Issue.

## Tests
Table tests of the check over the real STO strings above (all rejected) and good examples from `titles.md` (all accepted); API create and update return the error; plan import reports all violations without partial writes.

## Constraints
No commits, pushes, deploys, applied migrations or MCP writes. One heavy check at a time through `eight76 heavy`; scoped vitest with `--maxWorkers=1`. Never loosen a test.

## Report
`plans/fleet-board/reports/10-record-writing-check-report.md`: changes (file:line), every check with its command and result.
