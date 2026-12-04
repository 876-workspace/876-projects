<!-- 876:shared slug=projects/delivery-lifecycle revision=1 sha256=c715702cb92ceae2567f952986a632cceac765415ed4660fe982b3bff9a7ee08 — edit in 876 Projects, not here -->

# Delivery lifecycle

**Read when:** planning, importing, implementing, delegating, reconciling, or closing work tracked in 876 Projects.

**Skip when:** making a small untracked edit with no plan, Run, Decision, or 876 Projects lifecycle step.

- **Write the whole plan before the first worker.** Create the Goal and Issue in 876 Projects first. Then write `plan.md`, every phase's full Brief and every Decision, and import them before any worker starts. Never hold later Briefs back until an inventory, research or review is done. When reports change the plan, update the files and re-import so 876 Projects always holds the current plan.
- **Import plans with the existing Issue and Goal.** Pass `--issue` and `--goal` (or set `Goal:` in `plan.md` / `goal` in `manifest.json`) when running `plan.import` or `eight76 plans import`, so the Plan, existing Issue, and Goal link together instead of creating duplicates.
- **Merging is acceptance.** The orchestrator verifies the work before merge. Right after merging, the orchestrator runs `eight76 run finalize --run <id> --pr <url>`, which closes the Run Issue, phase Issues and every Issue the pull request delivers (an Issue it names as remaining, deferred, follow-up, related or out of scope stays open), completes the Goal when its Issues are closed, removes worktrees and ends sessions.
- **In review means a pull request is open.** Never leave an Issue In review as "waiting for the owner". If finalize cannot close an Issue, the orchestrator closes it and its Goal by hand before ending its session.
- **Starting implementation accepts agreed Decisions.** When implementation of a Run starts, its Plan becomes active and every Decision agreed in discussion (or recorded as the default under delegated authority) becomes accepted.
- **An open Decision blocks only its own part.** Mark unresolved Decisions open (`kind: "open-question"` or a title starting with `OPEN:`) and propose a recommended default in the decision text. Only the Briefs or phases referencing that open Decision wait; keep going on every unblocked part. Launching a worker on a blocked Brief is refused with `projects/brief-blocked-by-decision` unless `--allow-open-decisions` (or `allowOpenDecisions: true`) is passed on purpose.
- **Run `plan.reconcile` before removing a plan folder.** After merging, run `eight76 run finalize` and run the `plan.reconcile` workflow (`dryRun`) or `eight76 plans reconcile` until nothing remains, then delete `plans/<slug>/` in the same pull request.
