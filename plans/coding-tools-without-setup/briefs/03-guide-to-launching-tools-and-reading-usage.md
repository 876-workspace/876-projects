# Guide to launching tools and reading usage

## Objective

876 Projects has one guide for launching a coding tool and one for what the usage ring shows, both true to the released code.

## Scope

Read the merged code first: `cli/src/model-catalog.ts`, `cli/src/daemon/accounts.ts`, `usage-snapshot.ts`, `usage-collector.ts`, `sdk/src/usage-summary.ts`, `sdk/src/gateway-usage.ts` and `src/features/usage`. Write pages only. Publish with the `docs.write` workflow to project PROJ. Put no docs files in the repository.

## Requirements

1. "Launch a coding tool": install, sign in, launch by name; how a model is chosen; the refusals that remain and what to do about each.
2. "AI usage ring and accounts": what the ring's number is, what each state means, how accounts and plans are found, where each provider's numbers come from, and what to do when an account is not read. Include Vercel Token Pass and SuperGrok.
3. Short sentences, headings that name the task, tables for states and refusals.

## Constraints

Describe only behaviour you confirmed in the code. Include no account names, emails or keys.

## Out of scope

Code changes.

## Verification

Run the `docs.check` workflow for the paths this plan changed and fix the gaps it reports for these two pages.

## Deliverables

The two published pages and `plans/coding-tools-without-setup/reports/03-guide-to-launching-tools-and-reading-usage.md` with their names and slugs.
