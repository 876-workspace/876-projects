# Review of Phase 7 step B (uncommitted, 876 monorepo), then fixes

Repository `/root/projects/876`, branch `feature/invoice-agreed-rules`. Review the whole uncommitted diff: `git -C /root/projects/876 diff` plus the untracked files (`git status --short`). Read `/root/projects/876-projects/plans/software-understanding/research/07-owner-answers-round-1.md` (binding: the five agreed rules), `references/launch/07b-agreed-rules.md` (the task), and `reports/07b-agreed-rules-report.md` (claims, not facts).

## Review
This is money code. Write findings to the report as you go.
- **Correctness against the agreed rules.** Rule 1: draft and pending credit notes cannot be voided; issued ones still can, and the ledger reversal is right. Rule 2: the late-fee currency default is the base currency, conversion uses the active rate on the right date, and a missing rate skips safely. Rule 3: every content change after approval cancels the approval, with nothing missed (customer, lines, quantities, prices, discounts, taxes, dates, terms). Rule 4: the document discount is applied before tax, spread across lines in proportion, never above the net subtotal, and rounding remainders land deterministically. Rule 5: one half-up rounding everywhere it was changed, with no other module left on a different rule.
- **Money details:** minor units, currency precision (JMD and USD), negative totals, zero totals, credit notes and refunds that read the same totals.
- **Tenancy:** every query and every setting read is scoped to the organization; the two-organization tests really prove isolation.
- **Migrations**, if any: offline, safe on live data, defaults for existing rows.
- **Tests:** none deleted, skipped or loosened; the property tests really exercise the invariants, not trivial cases.
- **Code quality:** duplication, a second rounding or totals helper where one already exists, needless layers, unclear names, dead code. Follow `/root/projects/876/AGENTS.md`.
- **Scope:** nothing beyond the five rules, their settings and the property tests.
Findings: Blocker, Should fix, Nit, with file:line and a failure scenario.

## Fix
Every Blocker and Should fix, each with a test that fails first. Then rerun the touched suites.

Make no commits, pushes or Git state changes, and no MCP writes. Use local or test databases only, as each package's test configuration names them. One heavy command at a time through `eight76 heavy`, with `--maxWorkers=1`. Never delete, skip or loosen a test. Work through the whole task in this run, and write the report before you stop.

Report: `/root/projects/876-projects/plans/software-understanding/reports/review-07b-report.md`. Start with a verdict line, then the findings, the fixes with their tests, and the commands with their real results.

End with the 876 report line from your prompt.
