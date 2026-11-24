# Phase 5: Unneeded tables are gone and wide tables are split

## Blocked by
The owner's answers on the census. Only rows answered remove, merge or split are in scope.

## Work
1. Delete each removed model with its repository, service, route, SDK, MCP, page, test and guidance text in one change. Search for the model, table, route and prefix names until nothing remains.
2. Merge tables by copying rows, proving counts, then dropping the source.
3. Split `projects_executions` (60 columns): identity and outcome stay; heartbeat and runtime state that change every few seconds move to a one-to-one table so they do not rewrite the wide row. Measure the update path before and after.
4. Issues and runs: move rarely read text and provider snapshots out only if the census shows lists read them.

## Verification
Row counts, all database suites, typecheck, and a search proving no reference is left. Read `/issues`, `/agents`, `/runs` and one docs page in a browser.

## Report
`reports/05-remove-and-split-report.md`
