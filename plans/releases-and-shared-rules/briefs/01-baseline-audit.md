# Phase 01: baseline audit (read-only)

**Worker:** Argon high. **Worktrees:** Community `/root/projects/876-projects-release-plan` (read only), monorepo
`/root/projects/876` (read only; do not change its branch or files). **Output:** the report only.

## Goal

Facts the later phases depend on, collected once, with paths and line numbers.

## Collect

### B. Every format-version field

For each of these, say whether code **branches on its value** (format version) or only counts/compares newer
(revision counter), with the lines that prove it:

- monorepo `manifest_version` (all 40 files from `grep -rln manifest_version`), `packages/core/src/reports/definition.ts:75`
  report `version`, `provisioning-application-default-compat.test.ts` (what compatibility does it test?);
- Community `policyVersion`, `scopeVersion`, snapshot `version`, `contentSchemaVersion`, `TEMPLATE_SCHEMA_VERSION`,
  `schemaVersion` in `templates.capture.ts`, `layouts` `version`, docs `version`;
- anything else matching `[Vv]ersion\s*[:=]\s*[0-9]` or `_VERSION\s*=` in either repository outside tests and migrations.

### C. Stored data that carries a format version

Read the Prisma schemas only (no database access). For each column holding a format version: model, column, default.

### D. Feature status of earlier work

For each, say **verified in code** (name the function and test), **code without tests**, or **absent**:
preference resolution with locks; preference profiles; guidance scopes and applicability; guidance canary/stable;
`eight76 guidance import-repo`; mirrored refusal; Brief preference snapshots; plan folder import/export; Decisions with
revisions. Do not run the app.

### E. Deploy triggers

For each app in both repositories: Vercel `ignoreCommand`, Vercel production branch if recorded anywhere in the repo,
Netlify config, any workflow under `.github/workflows` that deploys or publishes. Say what triggers a production deploy.

### F. Package graph facts

1. Confirm the dependency graph in `research/evidence.md` (package graph section) and list differences.
2. List every import from `@876/ui` source into a domain package (`@876/crm`, `@876/time`, `@876/work`,
   `@876/communications`, `@876/account`, `@876/telemetry`) with file and symbol.
3. For `apps/876` and `apps/enterprise`: product name from metadata or layout title, and what the app is for, in one
   line each.

## Done when

The report has sections B–F (A was dropped: routes stay `/v1/`, D02), each a table with paths and line numbers, and an "Open questions" list.
