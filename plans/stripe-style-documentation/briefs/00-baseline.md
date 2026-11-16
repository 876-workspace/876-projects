# Phase 0: Baseline and confirmation (orchestrator)

No worker. The orchestrator does every step and writes `reports/00-baseline.md`.

## Steps

1. **Base branch.** If `feature/releases-and-shared-rules` has merged to `main`, branch `feature/stripe-style-documentation` from `origin/main`. Otherwise branch from `feature/releases-and-shared-rules` and record why. Use the main checkout (no worktrees).
2. **Revisions.** Record the deployed web and API revisions (Netlify, or the Vercel deploy the owner's screenshots came from: `876-projects.vercel.app`). Record whether PR #126's code is deployed. The screenshots show the Docs hub, so it probably is.
3. **Code map.** Read `research/code-map.md`. For each brief 01–09, answer its "Confirm first" list in the report, and correct the brief and plan §7 where the code map shows a different file, function or test. Correct briefs, never workers.
4. **Fixtures.** Store the four screenshot cases as test fixture data (page JSON shaped like the real read responses): the fleet endpoint page, the OIDC sign-in page, one business-rule page ("Execution rule evaluator") and the API reference set menu. Read the live pages through the API or MCP with read-only calls; do not write. Put the fixtures where the code map says web and API tests keep fixtures. If live reads are not possible, build fixtures from the screenshots and say so.
5. **Owner choices.** Confirm with the owner the four choices in plan §5 and the decisions' status (proposed → accepted). Record his words.
6. **876 records.** Create the Goal, goal plan, Decisions, Run Steps and Briefs (`runbook.md` §2) before the first worker.

## Report

Base commit; revisions; the confirm-first answers per brief; corrections made to briefs and §7; fixture locations; the owner's answers.
