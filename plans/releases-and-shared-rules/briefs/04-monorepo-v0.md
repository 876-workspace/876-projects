# Phase 04: monorepo v0 contracts

**Worker:** Codex Sol high. **Worktree:** `/root/projects/876-releases-wt` (monorepo), branch
`feat/releases-and-shared-rules`. Read `00-shared-rules.md` first (its database rules apply to the monorepo's test
database setup as documented in `docs/testing.md`; never a shared URL). Prerequisite: Phase 01 report section B
(which fields are format versions).

## 1. Provisioning manifest format is 0

Files: the 40 files from `grep -rln "manifest_version\|manifest-v1\|manifestVersion"` outside `prisma/migrations`
(list in Phase 01 report §B), centrally `packages/core/src/types/provisioning.ts`, `provisioning-policy.ts`,
`apps/api/prisma/schema/provisioning-manifest.prisma`, `provisioning-run.prisma`, `apps/api/src/modules/provisioning/*`,
`apps/api/src/services/provisioning-catalog*.ts`, `finance-provisioning*.ts`, `apps/api/scripts/import-provisioning.ts`,
`apps/console/src/features/provisioning/*`, `apps/billing-api/src/modules/finance-connections/*`, `docs/tenant-provisioning.md`.

- Types: `manifest_version: 0` (literal) everywhere `1` appears. Remove "permanent provisioning manifest v1 protocol"
  wording; call it "the provisioning manifest".
- `provisioning-policy.ts`: replace `manifest-v1` references with "the provisioning manifest".
- Validators (zod): `z.literal(0)`. Serializers emit `0`.
- Prisma: default `0`; migration `UPDATE … SET manifest_version = 0` on every table that stores it, then the default.
  Stored JSON documents that embed `manifest_version`: update in the same migration (`jsonb_set`).
- Seeds and import script: `0`.
- `provisioning-application-default-compat.test.ts`: read Phase 01's classification. If it tests a compatibility path
  that should not exist under D01, delete the path and the test; otherwise rename the file without "compat" and
  describe what it tests in its first line.
- Community mirror `sdk/src/shared/core/types/provisioning.ts` and `provisioning-policy.ts` (in
  `/root/projects/876-projects-release-plan`): same change, same commit series, after Core's is done. Note: Community
  must keep building against the Core API that is live until this phase deploys, so this mirror change is committed but
  ships in the same window as Core's deploy (runbook).

## 2. Report definition version

`packages/core/src/reports/definition.ts:75` (`version: z.number().int().positive()`): follow Phase 01's
classification. If code only compares or displays it (revision counter), leave it and add a one-line comment
"revision of this definition, not a format version". If code branches on it, make the format version `0` (literal) and
move revision counting to a separate `revision` field.

## 3. Flags

Rename `crm_v2` → `crm_requests` and `console_search_bar_v2` → `console_search_bar` wherever they appear (Phase 01 says:
tests only, `packages/core/src/access/context*.test.ts`). If a real flag key exists in seeds or Core data, rename it there
with a migration and report it.

## 4. Rule

Replace `.agents/rules/unversioned-defaults.md` with `guidance/rule-versions.md` (from the Community plan folder)
exactly, renamed to `.agents/rules/versions.md`; update its index rows the same way as 03a.

## Checks

- `pnpm --filter @876/core test`, `pnpm --filter @876/api test -- provisioning`, `pnpm --filter @876/console-app test -- provisioning`,
  `pnpm --filter @876/billing-api test -- finance-connections`.
- `grep -rn "manifest_version: 1\|manifest-v1\|v1 protocol" apps packages docs` → nothing outside migrations.
