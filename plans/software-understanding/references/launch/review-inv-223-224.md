# Review: INV-224 and INV-223 (rounding setting in project time pricing; import guard)

Repository `/root/projects/876`. The work is committed on branch `feature/invoice-agreed-rules` as `5d88bce79` (parent `d9d4247e2`). The checkout itself is on another branch and another worker edits its working tree: **do not check out, switch, stash, reset or edit anything in `/root/projects/876`**. Read the change with `git -C /root/projects/876 show 5d88bce79` and `git -C /root/projects/876 show 5d88bce79:<path>`. Read `/root/projects/876-projects/plans/software-understanding/references/launch/fix-inv-223-224.md` (the task) and `/root/projects/876-projects/plans/software-understanding/reports/fix-inv-223-224-report.md` (claims, not facts). Nobody has reviewed this code yet.

## Review
1. **Money.** Every amount is a BigInt in minor units; `roundQuotient` is applied once per amount, never twice; the organization's rounding mode reaches every caller of `calculateTimeAmount` that produces money (search them all, including invoices, profitability, summaries and exports); the default stays `half-up`. Daily pricing: rounding the half-day count and the amount separately must not change results that were correct before under `half-up`.
2. **Tenancy.** The rounding mode is read for the organization that owns the record, never another.
3. **INV-223 import guard.** It blocks what the rule says and nothing else; no bypass by a different import path.
4. **Tests.** They fail without the fix; mocks match the real signatures; none deleted, skipped or loosened. Prisma only in repositories.
5. **Code quality and scope.** No duplicate helpers, no dead code, nothing beyond INV-223 and INV-224. Follow `/root/projects/876/AGENTS.md`.

Findings: Blocker, Should fix, Nit, with file:line and a failure scenario. Write them to the report as you go.

## Fixes
Do not edit the checkout. For each Blocker and Should fix, write the fix and its failing-first test as a patch against `5d88bce79` to `/root/backups/876-inv-223-224-review-fixes.patch` (build it in a temporary `git worktree add --detach /tmp/inv-review 5d88bce79` only if you need to run something; remove that worktree before you stop, and run nothing that needs `pnpm install`). Name each patched finding in the report.

Make no commits, pushes or Git state changes in `/root/projects/876`. No MCP writes other than your own session and report. If 876 refuses something, keep working; it is never a reason to stop, ask or wait. Work through the whole task in this run and write the report before you stop.

Report: `/root/projects/876-projects/plans/software-understanding/reports/review-inv-223-224-report.md`. Start with a verdict line, then the findings and what the patch fixes.

End with the 876 report line from your prompt.
