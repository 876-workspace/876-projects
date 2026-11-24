# Phase 3: Projects can store agreed behaviour, settings, lifecycles, examples, terms and Brief revisions

## Goal
Plan §5 exists in the database, API, SDK and the six MCP tools, with the rules in §6 enforced by the server.

## Needs
Database plan phase 1 merged.

## Binding decisions
D02, D03, D06, D11, D15. "Only a person can mark something agreed or reviewed." "Health and coverage are computed."

## Touches
`apps/api/prisma/schema/{software,delivery,plans,project,docs}.prisma` and one new `knowledge.prisma`; one ordered set of migrations; `apps/api/src/modules/software`, new modules `glossary` and `behaviour`; SDK types, resources and contracts; MCP resource registration. No screens.

## Work
1. Schema exactly as plan §5. Convert Decision text: join context, decision and rationale into the body, keeping paragraphs. Remove the Brief successor fields; attach each successor as a note plus a revision on its predecessor when they share a phase, otherwise keep it as its own Brief.
2. State rules: a statement change writes a revision; changing the statement text returns `reviewed` to empty; `differs` needs an Issue; `agreed` needs a person; `question` needs a recommended answer.
3. One derived read model per entity: statements with the four facts, examples, settings, lifecycle, relations, decisions, issues, pages, changes; bounded, paged, permission filtered.
4. MCP: resources `statement`, `example`, `setting`, `lifecycle`, `glossary_term`, `behaviour_change`, `knowledge_source` through read, write and describe. No new tools. `projects_context` returns agreed rules and terms for the given paths within its current size caps.
5. Audit events through the existing activity writer.

6. One home for a rule: move existing business-rule page facts and open questions into statements, render those pages from them, and make `docs.undecided` read undecided statements. Extend `docs.why`, `docs.changes` and `software.change-tour`; add no parallel query. List what you reused and what you deleted.

## Verification
Migration rehearsal on a restored dump with row counts. Database tests: every constraint, revision on change, agent refused `agreed`, second organization isolated on every route, private project absent from lists. `pnpm check:database` adds no baseline entry. Delivery, plans, docs and projects database suites; typecheck.

## Report
`reports/03-knowledge-data-model-report.md`
