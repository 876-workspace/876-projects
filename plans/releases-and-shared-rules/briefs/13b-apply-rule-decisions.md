# Phase 13b: apply the rule decisions

**Worker:** Hydrogen high. **Repository:** Community only, `/root/projects/876-projects`, branch
`feature/releases-and-shared-rules` (claudebox lane). Read `00-shared-rules.md` first. Policy:
`guidance/rule-reconciliation.md`. Input: `reports/13-decisions.md`. Do not edit the monorepo.

## Do

1. For every row of `reports/13-decisions.md` whose decision starts with `fix-then-share` or is `retire`, and whose
   path exists under `.agents/` in this repository, make exactly the listed defect fixes in the Community copy
   (repoint `src/server*` to the existing `apps/api/` layout, fix the broken table in `rules/code/index.md`, the
   typo in `rules/api/index.md`, the dangling links, the deployment skill's Netlify wording, the stale commands).
   Rows that are `retire` and exist only in the monorepo need no change here.
2. Do not edit rows decided `share-all`, `share-platform`, `local-both`, `local-monorepo` or `community-only`.
3. Do not invent text. When a fix needs wording the row does not give, leave it and list it under
   `TODO(guidance)` in the report with the path and what is missing.
4. Run `pnpm check:instructions`. Fix only what the check reports about your edits.

## Report

`reports/13b-apply-rule-decisions-report.md`: per path, what you changed or why not; every check as command, result,
observed / not-run / could-not-run-here; the `TODO(guidance)` list. Do not commit, push or deploy.
