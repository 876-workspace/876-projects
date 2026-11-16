# Runbook: orchestrating the Stripe-style documentation plan

For the orchestrator of the follow-up session. Planning was done on 2026-11-16 (PROJ-238). Nothing is implemented yet.

## 1. Read first (in this order, nothing else)

1. `plan.md` (all of it).
2. `decisions/D01`–`D16` (one screen each).
3. `research/comparison.md`: how the four reviews and Codex's plan compare, and what each contributed.
4. `research/code-map.md`, the sections each brief names, when you prepare that brief.
5. `briefs/00-worker-rules.md`, then each brief when you launch it.
6. `guidance/agent-text.md`: the text workers install verbatim. The owner owns this wording.

Do not read research reports A, B or C in full. They are large (about 190 KB each) and their conclusions are in the decisions and the comparison. Open a section only when a brief cites it.

## 2. 876 records before the first worker (the 876 way)

1. **Authorization.** Ask the owner to accept the decisions and the plan §5 choices. Record his words with `authorization_record` on the implementation Issue (implement, fix, verify, document; prohibitions: no stored documentation prose edits; no PRs until all phases are done).
2. **Issue and Goal.** Create one Issue in PROJ, "Stripe-style documentation reader, navigation and writing standard", that depends on PROJ-238. Create a Goal ("Docs read like Stripe's and stay that way") and attach the Issue.
3. **Goal plan.** `plan_create`, kind `goal-plan`, from `plan.md` §1–§3 and §8 (current behaviour with evidence, intended change, proof, out of scope). Then `issue_plan_upsert` for the Issue.
4. **Decisions.** `decisions_create` for D01–D16 on the Run, with their files' text, linked to the amended PD decisions.
5. **Run.** `runs_create` (pattern `parallel`, strategy `delegated`, branch `feature/stripe-style-documentation`), then `run_steps_create` for Phase 0 … Phase 11 named "Phase N".
6. **Briefs.** One `briefs_create` per worker with `stepId`, `scopePaths` from plan §7 (as corrected by Phase 0), `forbiddenPaths`, size and verification. The body is the brief file's text plus "Read `briefs/00-worker-rules.md` first."

## 3. Phase 0 (you, no worker)

Follow `briefs/00-baseline.md`. It picks the base branch, records revisions, answers every "Confirm first" from the code map, corrects briefs and plan §7, builds fixtures, and confirms the owner's choices.

## 4. Workers

**Every phase is done by Claude Opus: the orchestrator and every worker or sub-agent.** The owner, 2026-11-16: "note that all phases will be completed by claude opus. I cannot afford to get this wrong." This overrides the standing "no Opus, Sonnet high" rule and the agy, Codex and Sonnet routing used for other work. No phase of this plan is delegated to Gemini (agy), Codex, Sonnet, Haiku or any free model, and there is no fallback to them. If Opus is unavailable, stop and wait. Do not substitute.

| Phase | Who | Notes |
| ----- | --- | ----- |
| 0, 9, 11 | The orchestrator (Claude Opus) | No worker |
| 1, 2, 3, 4, 5, 6, 7, 8, 10 | One Claude Opus worker per phase, each with its own Brief | Phases in one wave may run in parallel when their files do not overlap (plan §7) |

- Launch each worker so it joins its Brief: `eight76 run --harness claude --model opus --name <phase> --cwd /root/projects/876-projects --brief <briefId> -- <prompt>`, or a Claude Code sub-agent with `model: opus` whose prompt is "Call brief_context with Brief <id> and follow it; read `plans/stripe-style-documentation/briefs/00-worker-rules.md` first." A plain sub-agent prompt without a Brief is not enough.
- Give each worker only its Brief, not the orchestrator's conversation.
- Keep at most about three concurrent workers on this host (7.6 GB). Never more than two test processes at once.
- Work in the main checkout `/root/projects/876-projects` on `feature/stripe-style-documentation`. No worktrees.
- The research and code map for this plan were done by agy (Gemini) on 2026-11-16, before this rule. They are inputs only. Phase 0 re-checks every code-map fact a brief relies on before the brief is used.

Monitor only through 876 session state (`sessions_list`), the Execution Report (`execution_report_get`), `git status` and `git diff`. Never read worker logs, transcripts or output files.

## 5. Order

```
Phase 0 ─► Wave 1:  1 (reader mode) · 3 (navigation) · 5 (templates) · 7 (rules)   [disjoint files]
           review, test, commit each
       ─► Wave 2:  2 (tiers, needs 5) · 4 (article and code panel, needs 2 and 3) · 6 (checks, needs 5)
           2 before 4 if both touch docs-data.tsx; otherwise in parallel
       ─► Wave 3:  8 (guidance)
       ─► Wave 4:  10 (verification) ─► 11 (handoff: owner review, PR, one production deploy, guidance release)
       ─► Wave 5:  9 (PROJ adoption, owner approves the manifest first)
```

## 6. Review and commit

- Workers never commit. After each worker:
  1. read its Execution Report;
  2. read the diff;
  3. run its named tests yourself;
  4. check the verbatim text against `guidance/agent-text.md`;
  5. commit in logical commits on the branch, with no AI attribution lines.
- Send fixes back as a follow-up Brief (`lineageKind: follow-up`) to the same harness. After two failed attempts, fix it yourself if it is small, or escalate per §4.
- After each wave, run the changed packages' typecheck and tests once (not per worker).

## 7. Docs for this work itself

This plan changes Projects' own documentation system. At the end, run `docs_check` on the changed paths and resolve each requirement with `docs_write` or a no-impact reason. The new checks (Phase 6) apply to these writes too.

## 8. Stop conditions

Stop and ask the owner when:

- a decision has to change;
- a brief needs a file another phase owns and the two cannot be sequenced;
- verbatim text does not fit a length budget;
- Phase 9's manifest is ready;
- anything would edit stored documentation prose.
