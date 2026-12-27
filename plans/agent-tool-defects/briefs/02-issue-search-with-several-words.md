# Issue search with several words

Issue: PROJ-1489. Report: `reports/02-issue-search-with-several-words.md`

## Objective

A search for several words finds the Issues that hold all of them, in any order.

## Scope

- the file that builds the condition for the Issue list parameter `search`. Find it with `grep -rn "search" apps/api/src --include=*.ts` from the list route of `apps/api/src/modules/issues/issues.routes.ts`. Change that one file
- the test file beside each of them

## Current code

- `GET` of the Issue list with `search=complete Run` finds only the Issue that holds this exact phrase. `search=complete` finds many.
- The search looks in the title, the identifier and the description.

## Requirements

1. Split the text at spaces. An Issue matches when each word is in the title, the identifier or the description. The words may be in different fields.
2. Upper and lower case do not matter, as today. Use at most 8 words and ignore the rest.
3. A text in double quotes is one phrase, without the quotes.
4. One word gives the same result as today. Paging and the other filters stay as they are.
5. Build the condition with Prisma, without raw SQL. If the present one is raw SQL, keep that form and pass every word as a parameter.

## Tests to write

- Two words in different fields find the Issue.
- A word that is nowhere finds nothing.
- A quoted phrase in another order finds nothing.

## Verification

`pnpm --filter @876/projects-api exec vitest run src/modules/issues --maxWorkers=2`. Read `guidance/worker-rules.md` of this plan first.
