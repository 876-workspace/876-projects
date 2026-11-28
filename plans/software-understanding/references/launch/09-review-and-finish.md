# Phase 9, step 2: review the split, then finish the ten priority resources

Repository `/root/projects/876`, branch `feature/contract-words` at `e89dc3fd1`. The working tree holds only the contract words, split from the parked work by another worker. Read `plans/software-understanding/briefs/09-contract-words.md` in `/root/projects/876-projects` (the Phase 9 goal) and `plans/software-understanding/reports/09-unpark-split-report.md` there (claims, not facts). Do not commit, push, switch branches, stash or reset. Do not touch `/root/backups/876-invoice-fixes-split.patch` except to read it.

## 1. Review the split
- Every file in the working tree changes only words: descriptions, examples, summaries, `docField`, `.meta(...)`, contract checks, baselines and contract tests. Anything that changes what the code does is an Invoice fix: move it to the Invoice patch (rewrite that patch so the two parts still equal the parked work) and say so.
- Nothing in the working tree deletes, skips or loosens a test.
- Descriptions are true to the code: spot-check at least 30 field and operation descriptions across the ten resources against the handlers and schemas. Wrong words are worse than none.
Findings: Blocker, Should fix, Nit, with file:line. Write them to the report as you go, then fix them.

## 2. Finish
1. Fix the 8 `@876/billing-api` type errors in the report's section 4, so `pnpm --filter @876/billing-api typecheck` exits 0.
2. Close the 66 missing `x-sdk-example`s on the ten priority resources: a compiling example where an SDK method exists; where none exists (the 4 `/public/documents/{token}/*` routes, integration mirrors without a method), mark the operation as not in the SDK in the way the contract checks already support, and name each one in the report.
3. Keep `check:contract-words` at 100% operations and fields for the ten resources.

## Checks
Through `eight76 heavy`, one at a time, `--maxWorkers=1`: `@876/billing-api` `api:contract:check` and `check:contract-words`; the contract tests under `apps/billing-api/src/http/openapi/`; the `@876/billing`, `@876/billing-api` and `apps/invoice` typechecks (`NODE_OPTIONS=--max-old-space-size=6144`); `boundaries` (baseline 158, may not grow).

Make no MCP writes other than your own session and report. Use local or test databases only. Never delete, skip or loosen a test. If 876 refuses something, keep working; it is never a reason to stop, ask or wait. Work through every step in this run and write the report before you stop.

Report: `/root/projects/876-projects/plans/software-understanding/reports/09-review-and-finish-report.md`: a verdict line on the split, the findings and fixes, the type errors fixed, the table of the ten resources with operations, examples and fields, the operations marked not in the SDK, and the commands with their real results.

End with the 876 report line from your prompt.
