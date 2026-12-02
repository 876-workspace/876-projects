<!-- 876:shared slug=projects/delivery-lifecycle revision=1 sha256=c715702cb92ceae2567f952986a632cceac765415ed4660fe982b3bff9a7ee08 — edit in 876 Projects, not here -->
# Delivery lifecycle

**Read when:** planning, importing, implementing, delegating, reconciling, or closing work tracked in 876 Projects.

**Skip when:** making a small untracked edit with no plan, Run, Decision, or 876 Projects lifecycle step.

- **Import plans with the existing Issue and Goal.** Pass `--issue` and `--goal` (or set `Goal:` in `plan.md` / `goal` in `manifest.json`) when running `plan.import` or `eight76 plans import`, so the Plan, existing Issue, and Goal link together instead of creating duplicates.
- **Issue status is live.** An Issue moves to In progress (`in-progress`) when a worker or orchestrator starts it, In review (`in-review`) when its PR opens or only owner-led verification remains, and Done (`done`) when its PR merges; back to To do or Canceled when work is abandoned. 876 makes these moves automatically (delegation start, a final completed report, a merged linked PR, finalize and reconcile); they only go forward, never touch Canceled Issues, and are recorded in Issue history with the actor.
- **Statuses flow on their own.** Briefs, phases/Steps, Runs, Plans, Run-linked Issues, and Goals update server-side from final Execution Reports, Run completion, and Issue state transitions. Submit a final Execution Report and complete the Run instead of closing each layer by hand.
- **Starting implementation accepts agreed Decisions.** When implementation of a Run starts, its Plan becomes active and every Decision agreed in discussion (or recorded as the default under delegated authority) becomes accepted.
- **An open Decision blocks only its own part.** Mark unresolved Decisions open (`kind: "open-question"` or a title starting with `OPEN:`) and propose a recommended default in the decision text. Only the Briefs or phases referencing that open Decision wait; keep going on every unblocked part. Launching a worker on a blocked Brief is refused with `projects/brief-blocked-by-decision` unless `--allow-open-decisions` (or `allowOpenDecisions: true`) is passed on purpose.
- **Run `plan.reconcile` before removing a plan folder.** After merging, run `eight76 run finalize` and run the `plan.reconcile` workflow (`dryRun`) or `eight76 plans reconcile` until nothing remains, then delete `plans/<slug>/` in the same pull request.
