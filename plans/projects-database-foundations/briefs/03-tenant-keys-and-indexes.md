# Phase 3: Cross-tenant links are impossible and every foreign key is indexed

## Goal
The database itself refuses a link between two organizations.

## Binding decisions
"We make those keys composite first."

## Work
1. Add `@@unique([tenantId, id])` to every tenant-owned parent that lacks it.
2. Convert the 237 single-column tenant relations to `(tenant_id, parent_id) → (tenant_id, id)`. For `SetNull`, write hand SQL `ON DELETE SET NULL (parent_id)`; keep a comment in the schema because Prisma cannot express it.
3. Add `tenant_id` to child tables that lack it (`projects_project_members`, `projects_issue_labels`, `projects_execution_launch_provenance`, `projects_docs_revision_sections` and the rest the check reports), filled from the parent. Global catalogs and `projects_local_*` stay and go on the exception list.
4. Index every remaining uncovered foreign key. Drop the 26 prefix-duplicate plain indexes. Review the 10 indexes on frequently written time columns: drop unless a named query needs it.
5. Split the migration into ordered files of one subject each: issues, plans and delivery, docs and software, releases and code, people, the rest.

## Verification
A generated database test tries a cross-tenant insert for every composite relation and expects rejection. Restored dump: constraint validation finds zero violations, or each violation is listed with a fix. All database suites pass. `pnpm check:database` baseline shrinks to the exception list.

## Report
`reports/03-tenant-keys-and-indexes-report.md`
