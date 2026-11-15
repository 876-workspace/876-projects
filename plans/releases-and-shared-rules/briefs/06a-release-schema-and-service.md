# Phase 06a: release schema and service

**Worker:** Codex Sol high. **Branch:** `feature/releases-and-shared-rules`. Read `00-shared-rules.md` first.

## Read first

`apps/api/prisma/schema/release.prisma`, `apps/api/src/modules/releases/*` (all files), `apps/api/prisma/schema/software.prisma`
(`SoftwareEntity`), `apps/api/src/modules/software/` (how entities are read), the permission catalog used by
`releases.routes.ts` (`projects.view`, `projects.edit`) and where it is defined, `apps/api/src/platform/ids.ts`.

## Schema (one migration)

```prisma
model ReleaseUnit {
  id               String  @id
  tenantId         String  @map("tenant_id")
  projectId        String  @map("project_id")
  softwareEntityId String  @unique @map("software_entity_id")
  packageName      String? @map("package_name")
  repositoryId     String? @map("repository_id")
  sourcePath       String? @map("source_path")
  distribution     String  @default("none") // npm | tarball | netlify | vercel | container | store | none
  tagPrefix        String  @map("tag_prefix")   // e.g. "invoice" or "@876/billing"
  releasePolicy    String  @default("manual") @map("release_policy") // manual | train
  deployConfig     Json?   @map("deploy_config") // provider site/project ids and commands, no secrets
  createdAt        BigInt  @map("created_at")
  updatedAt        BigInt  @map("updated_at")
  // relations: tenant, project, softwareEntity, repository, releases, changeEntries
  @@unique([tenantId, packageName])
  @@unique([tenantId, tagPrefix])
  @@index([tenantId, projectId])
  @@map("projects_release_units")
}
```

`Release` (clean cut): add `releaseUnitId` (required), `version`, `channel` (`alpha | beta | stable`), `commitSha`,
`tag`, `buildNumber Int?`, `artifact Json?`, `billOfMaterials Json?`, `standardsSnapshot Json?`, `notes Json?`,
`approvedByUserId`, `approvedAt`, `publishedAt`, `revision Int @default(1)`; replace `@@unique([projectId, name])` with
`@@unique([releaseUnitId, version])`; `status` values `draft | candidate | released | withdrawn` (default `draft`).
Keep `name` (display), `description`, dates, Issue relation.

`ChangeEntry` and `Deployment`: fields exactly as plan §10 (copy from there), ids from `ids.ts` (add prefixes `relu`,
`chg`, `dep` in the existing style).

Migration data step: for each Project that has Releases, create a Software entity (`kind application`, key
`<project-slug>`, name = Project name, `origin generated`) and a `ReleaseUnit` (`tagPrefix` = project slug), attach its
Releases, map status `planned → draft`, `released → released`, `archived → withdrawn`, set `version` to the Release
`name` when it parses as `0.x.y` (after stripping a leading `v`), else `0.0.<n>` in creation order and keep `name`.

## Service rules (`releases.service.ts`, new `release-units.service.ts`, `change-entries.service.ts`, `deployments.service.ts`)

- Version must match `^0\.(0|[1-9]\d*)\.(0|[1-9]\d*)(-(alpha|beta)\.(0|[1-9]\d*))?$` → else `projects/release-version-invalid`.
- Unique per unit → `projects/release-version-taken`.
- Transitions: `draft → candidate → released`; `draft|candidate → withdrawn`; `released → withdrawn`. A released
  Release accepts no other field change → `projects/release-immutable`. Every write takes `expectedRevision`.
- `prepare(unit)`: collects unreleased `ChangeEntry` rows of the unit; proposes version = latest released version with
  patch+1, or minor+1/patch 0 when any entry is `breaking` or `bump = minor`; first release ever proposes `0.1.0`;
  `--pre alpha` proposes `<next>-alpha.<n>`. Creates the draft and links the entries (`releaseId`).
- `release` (to `released`) requires status `candidate` (`projects/release-not-candidate`), `commitSha`, `tag`; sets
  `publishedAt`; when `releases.requireStandardsCheck` is on for the organization (preference; add the definition to
  `sdk/src/preferences/catalog.ts` with default `false`) requires the latest standards-check Verification on the unit's
  repository to be clean → `projects/release-standards-check-required`. If the Verification lookup does not exist yet,
  leave `TODO(guidance)` and report (Phase 15 adds it).
- `Deployment` production rows require the Release `released` → `projects/deployment-not-released`.
- Derived reads (one service function each, tested): `currentVersion(unit, environment)` = latest `succeeded`
  Deployment; `pending(unit)` = unreleased entries; `consumers(unit)` = units with a Software relation `uses`/`consumes`
  to this unit's entity (any Project the caller can read) plus their latest production bill of materials entry for this
  package → `behind` count in releases; `breakingAvailable` when any newer release of this unit has a breaking entry.
- Activity events for every transition with the verified actor (reuse `releases.activity.ts`).
- Error codes and messages: `guidance/mcp-tools.md` § Errors; add them to `apps/api/src/http/errors.ts`.

## Permissions

Add `releases.manage`, `releases.publish`, `deployments.record`, `deployments.promote` beside the existing Projects
permissions (same catalog, same mechanism). Reads stay `projects.view`. Mapping to roles: follow how `projects.edit` is
granted; `releases.publish` and `deployments.promote` go only to the roles that hold Project admin rights. Report the
exact mapping.

## Tests

Unit tests for version validation, proposal, transitions, immutability; integration tests (throwaway DB) for the
migration data step, prepare → candidate → released → deploy, derived reads with two Projects and a cross-Project
relation, scenario I (change `repositoryId`, history unchanged).

## Additions from the feature review (D19)

- `Release.artifact` is typed (zod in `releases.schemas.ts`): `{ kind: 'tarball' | 'commit' | 'build', location, sha256, builtAt, builder: { machine, actor }, migrations?: string[] }` (I44, I17).
- `ReleaseUnit.notesTemplate` (`String?`): a Markdown skeleton for public notes used by `release_notes_context` (Linear's per-pipeline template).
- `ReleaseUnit.deployConfig` accepts `smoke: { url, expectStatus?, timeoutMs? }` and `migrationGlobs: string[]` (default `["**/prisma/migrations/**"]`) (I15, I17). No secrets.
