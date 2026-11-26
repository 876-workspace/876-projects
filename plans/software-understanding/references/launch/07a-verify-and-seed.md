# Phase 7, step A: verify the Invoice survey and draft the quotes and invoices book

Read `plan.md` (sections 5 and 6), decisions D02, D12 and D15, `briefs/00-shared-rules.md`, `briefs/07-quotes-and-invoices.md` and `research/invoice-understanding-survey.md` (a draft from 24 November; claims, not facts).

Code: the 876 monorepo at `/root/projects/876`, branch `main`, commit `0c6764bc2` or later. **Read only.** Do not edit, build, install, switch branches or run anything that writes there. Read with `git -C /root/projects/876 show`/`grep` or by opening files.

## 1. Verify
For every question in survey section 5 (24), and every quotes or invoices row of sections 2 and 3, read the code at current `main` and record one verdict: **confirmed** (file:line), **already fixed** (the commit that fixed it), **wrong** (what the code does instead), or **unsure** (what you could not read). PR #1047 (`0c6764bc2`) changed quote saving and invoice email, so recheck those rows first. Also check whether the five INV defects filed on 24 November still reproduce: draft credit-note void, approval fingerprint, fixed late-fee currency, uncalled expense recovery, the quote-editing setting.

## 2. Draft the book (Brief 07 item 1) as data, not as records
Write `research/07-quotes-invoices-seed.json`, matching the Phase 3 contracts in `sdk/src/types/knowledge.ts` and `sdk/src/types/software.ts` (read them):
- entities: the quotes and invoices modules, their settings (`setting` kind) and lifecycles, with relations;
- each lifecycle's states and transitions, including the moves that are not allowed;
- statements for every rule, default, permission, failure and limitation the code shows, each with `observed` set (`matches`, `differs` or `absent`), observed text, file:line and commit `0c6764bc2`, risk (`low` to `critical`), and `intent: "undecided"`. A known defect is `observed: "differs"`, with `question` and `recommendedAnswer` filled in. Nothing is `agreed`; only the owner sets that;
- for each high or critical statement, one example in plain fields (starting point, action, expected result), with amounts in JMD.

## 3. Draft the owner's questions (Brief 07 item 2, decision D12)
Write `research/07-owner-questions.md`: every open question, ranked riskiest first (money, tax, customer-visible, then the rest). Each gets one line of what happens today, a recommended answer, and a worked example in JMD. Put a heading over the first five: "Round 1". Write for a product owner, not a developer: no file paths in the question text; put code references in a footnote line under each.

No MCP writes, no commits, no Git changes in either repository. Run no heavy commands; this is reading.

Report: `reports/07a-verify-and-seed-report.md`: a counts table (confirmed, fixed, wrong, unsure), the five INV defects' status, files written, and what you could not verify.

End with the 876 report line from your prompt.
