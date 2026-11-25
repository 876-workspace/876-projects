# Fix Phases 1 to 3, database phase 1 and batches A to C (starts after the Phase 4 and 5 fixes are committed)

Read in full: plan.md, decisions/, briefs/00-shared-rules.md, 01, 02, 03, 03b, 11 (for the access rules that belong there), the linked plan ../projects-database-foundations/{plan.md,briefs/01-rules-ids-and-guard.md}, reports/audit/audit-a.md, and Scope 2 of reports/audit/audit-b.md. Same working, database, check and report rules as references/launch/fix-04-05-sonnet.md. Findings are claims: confirm each in code, fix it with a test that fails today, or say why it is wrong. Do not redo items already fixed by the Phase 4 and 5 worker (reports/fix-04-report.md, fix-05-report.md).

Required before Phase 6, confirmed by the orchestrator:
1. A signed-in web user must reach the API as a server-verified person, so Agree, Reject and Mark reviewed work and a private project is hidden from non-members. Today the web client sends only the service credential and every web user is treated as a service. Reuse the existing session verification; a header alone never proves a person, and a worker never becomes one.
2. Project visibility is checked in none of exports, issues, plans, delivery and reports. Brief 11 owns the one access function and full route matrix: here, enforce private-project read and write on the routes Phases 2 to 5 added or changed, and list every other route for Phase 11.
3. Verified: the latest result decides, so a newer failure removes it; statement, example and transition bindings can be written; a verification can name a statement or example through MCP; lifecycle edits keep IDs.
4. Issue closing must not cancel live workers on the server (PROJ-107).
5. Then every other confirmed finding in audit-a and audit-b Scope 2.

Report: reports/fix-01-03-report.md.

Added after the database phase 1 review (25 November): the stricter checker baselined columns that plan section 5 says need a CHECK: `KnowledgeSource.recordType`, `SoftwareBindingLink.ownerType`, `SoftwareBindingLink.confidence` if new, `SoftwareEntityRelation.type`, `Verification.subjectType`, and any other Phase 3 to 5 column in the `state-check` and `tenant-*` lists. Constrain them in a migration and remove their baseline entries. Also do "Not done / for the next worker" in reports/fix-db1-workers-report.md.
