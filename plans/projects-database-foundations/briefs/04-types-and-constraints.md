# Phase 4: Types, states and required columns are enforced

## Work
1. The 5 plain timestamps become BigInt seconds where the model uses seconds, otherwise `Timestamptz(3)`. Fix the one `createdAt Int`.
2. CHECK constraints for the 144 state-like columns. The value list comes from the one Zod enum that owns it; export it once and generate the SQL from it. Columns without an owning enum get one first.
3. Make the 2 nullable `tenant_id` columns required and review every nullable column the lifecycle always fills.
4. Rename the 27 camelCase columns with `@map`; no TypeScript change.
5. Usage percentages may stay `Float` only as measurements; say so in a model comment. Nothing summed or billed uses Float.
6. JSON columns that the census shows are filtered become columns or child tables.
7. Remove database fields named as schema or policy versions (`contentSchemaVersion`, `policyVersion`, `structureVersion`) where nothing branches on them.

## Verification
For each constraint, an insert of a bad value fails. Restored dump validates. Database suites and typecheck pass.

## Report
`reports/04-types-and-constraints-report.md`
