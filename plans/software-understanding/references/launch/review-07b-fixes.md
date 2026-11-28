# Second review of Phase 7 step B (uncommitted, 876 monorepo), then fixes

Repository `/root/projects/876`, branch `feature/invoice-agreed-rules`. The uncommitted diff (`git diff` plus the untracked files in `git status --short`) is step B (the five agreed Invoice rules) plus one reviewer's fixes for its own findings. Nobody has reviewed those fixes. Read:
- `/root/projects/876-projects/plans/software-understanding/research/07-owner-answers-round-1.md`: binding; the five agreed rules.
- `/root/projects/876-projects/plans/software-understanding/references/launch/review-07b.md`: the first review's brief.
- `/root/projects/876-projects/plans/software-understanding/reports/review-07b-report.md`: its findings and fixes; claims, not facts.

This is money code.

## Review
1. **Each fix B1–B5 and S1–S6 is right for every caller, not only its test.**
   - B1 (approval cancelled on a material edit): every write path that changes customer, lines, quantities, prices, discounts, taxes, dates or terms cancels an `APPROVED` request inside the same transaction. That covers invoices, quotes, expenses, expense billing, credit notes, sales orders, recurring templates and imports. Name any path that is missed. A notes-only edit keeps the approval (rule 3 lists the fields).
   - B2: late fees skip safely on a missing rate, and are recorded once.
   - B4 and B5: the rounding mode and discount timing settings are read once per organization and used the same way in every module. No module is left truncating or hardcoding half-up. No second rounding or totals helper exists beside `roundQuotient` and `allocateDocumentDiscount` in `packages/core/src/lib/money/document-totals.ts`.
2. **Money details.** Minor units; JMD and USD (and JPY, with zero decimals); zero and negative totals; credit notes and refunds read the same totals; a document discount never exceeds the net subtotal; remainders land deterministically.
3. **Tenancy.** Every query and every setting read is scoped to the organization. The approval cancellation can never touch another organization's requests.
4. **Tests.** Property tests exercise real invariants. Mocks match the real signatures. None deleted, skipped or loosened. Prisma is imported only in repositories (the `boundaries` check, baseline 158).
5. **Code quality.** Duplication, needless layers, test-shaped production code, unclear names, dead code. Follow `/root/projects/876/AGENTS.md`.
6. **Scope.** Nothing beyond the five rules, their settings and their tests.

Findings: Blocker, Should fix, Nit, with file:line and a failure scenario. Write them to the report as you go.

## Fix
Fix every Blocker and Should fix, each with a test that fails first. Then rerun the touched suites, the typechecks the first report ran (`NODE_OPTIONS=--max-old-space-size=6144` for `@876/invoice-app` and `@876/billing-api`), `boundaries` and `api:contract:check`. Every heavy command goes through `eight76 heavy`, one at a time, with `--maxWorkers=1`.

Make no commits, pushes or Git state changes. No MCP writes other than your own session and report. Use local or test databases only. Never delete, skip or loosen a test. If 876 refuses something, keep working; it is never a reason to stop, ask or wait. Work through the whole task in this run and write the report before you stop.

Report: `/root/projects/876-projects/plans/software-understanding/reports/review-07b-fixes-report.md`. Start with a verdict line, then the findings, the fixes with their tests, and the commands with their real results.

End with the 876 report line from your prompt.
