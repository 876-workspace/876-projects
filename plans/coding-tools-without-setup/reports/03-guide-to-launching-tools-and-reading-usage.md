# Guide to launching tools and reading usage

## Summary

Two how-to pages are published in project PROJ. They were written from the code in this worktree on `docs/coding-tools-guides`. The deployed version was not checked. No code changed and no docs file was added to the repository.

## Pages

| Name                       | Unit key                                | Slug                                    | Page ID                                |
| -------------------------- | --------------------------------------- | --------------------------------------- | -------------------------------------- |
| Launch a coding tool       | `how-to:cli/launch-a-coding-tool`       | `unit-83282bfe05a24f0afca1d1fc6ee0158d` | `dpg_01a2abb448ed706692daaa231c81cec7` |
| AI usage ring and accounts | `how-to:app/ai-usage-ring-and-accounts` | `unit-3bcf4d8fb1ae710b16de8969eb987760` | `dpg_01a2abb44b077766b857923127859f88` |

## Verification

- `docs.write` — observed: the third call published both pages. The first was refused for the unit key format, the second for headings outside the how-to set. Task headings are now subheadings.
- `docs.write` findings — observed: one warning, DW-05 on the word "lately". It is kept because `Not read lately` is the text the sheet shows.
- `docs.check` on 34 source paths from the plan's commits, tests and plan files left out — observed: `completionBlocked: false`. Both pages are listed as covering their sources, not stale. It reports their status as `draft`, with a published revision ID.
- Tests, typecheck and lint — not run. No code changed.

## Open documentation gaps

These are outside the two pages and were not written.

- Package overviews for `cli`, `mcp` and `sdk`.
- An integration page for `cli/src/integration/doctor.ts`.
- `docs.check` marks "Keep the AI catalog current" stale for `sdk/src/ai-catalog/seed/harness-models.ts`.

## Limits of what the pages say

- Sign-in commands are named for Claude and Codex only.
- The pages leave out T3 runtime installs.
- The `eight76` install steps are the from-checkout steps in `cli/README.md`.
