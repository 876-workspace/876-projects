import { fileURLToPath } from 'node:url'
import { Prisma, type PrismaClient } from '../db/generated/prisma/client.js'
import {
  clearProjectIssueReleasesInTx,
  rekeyMovedProjectIssueInTx,
} from '../modules/issues/issues.repository.js'
import { generateId } from '../platform/ids.js'
import { nowUnixSeconds, toDbUnixSeconds } from '../platform/timestamps.js'

export interface MergeOptions {
  organizationId?: string
  sourceKeys?: readonly string[]
  targetKey?: string
  cloudKey?: string
  apply: boolean
}

export interface IssueMoveRecord {
  issueId: string
  fromIdentifier: string
  toIdentifier: string
  fromProjectKey: string
}

export interface DocsMoveRecord {
  pageId: string
  fromProjectKey: string
  fromKey: string
  toKey: string
  markedPrivate: boolean
}

export interface TenantMergeReport {
  tenantId: string
  organizationId: string
  targetProject: { id: string; key: string; name: string }
  sourceProjects: Array<{
    id: string
    key: string
    name: string
    wasArchived: boolean
  }>
  issuesMoved: IssueMoveRecord[]
  docsPagesMoved: DocsMoveRecord[]
  cloudPagesMarkedPrivate: number
  membersMerged: number
  membersDeduplicated: number
  teamsMerged: number
  teamsDeduplicated: number
  tableCountsBefore: Record<string, number>
  tableCountsAfter: Record<string, number>
  archivedSourceKeys: string[]
  nextIssueNumberBefore: number
  nextIssueNumberAfter: number
}

export interface MergeReport {
  mode: 'dry-run' | 'apply'
  tenants: TenantMergeReport[]
}

const ROLE_PRIORITY: Record<string, number> = {
  lead: 3,
  editor: 2,
  member: 2,
  viewer: 1,
}

const SIMPLE_PROJECT_ID_TABLES = [
  'projects_attachment_links',
  'projects_automation_rules',
  'projects_behaviour_changes',
  'projects_budgets',
  'projects_captures',
  'projects_custom_module_records',
  'projects_custom_modules',
  'projects_cycles',
  'projects_delegation_tokens',
  'projects_delivery_events',
  'projects_discussions',
  'projects_docs_baseline_entries',
  'projects_docs_generated_sources',
  'projects_docs_page_links',
  'projects_docs_requirement_resolutions',
  'projects_docs_revisions',
  'projects_docs_search_documents',
  'projects_event_links',
  'projects_harness_sessions',
  'projects_import_jobs',
  'projects_lifecycle_states',
  'projects_lifecycle_transitions',
  'projects_plan_artifacts',
  'projects_plan_associations',
  'projects_plan_phases',
  'projects_plan_revisions',
  'projects_project_baselines',
  'projects_project_template_instantiations',
  'projects_rates',
  'projects_release_units',
  'projects_run_tasks',
  'projects_runs',
  'projects_runtime_events',
  'projects_runtime_observer_instances',
  'projects_runtime_session_bindings',
  'projects_software_binding_links',
  'projects_software_examples',
  'projects_software_settings',
  'projects_software_statements',
  'projects_task_lists',
  'projects_time_entries',
  'projects_usage_daily_totals',
  'projects_usage_observations',
  'projects_walkthroughs',
  'reconciliation_obligations',
] as const

const ALL_COUNTED_TABLES = [
  'projects_issues',
  'projects_releases',
  'projects_docs_pages',
  'projects_docs_sections',
  'projects_docs_publications',
  'projects_docs_aliases',
  'projects_docs_baselines',
  'projects_docs_collector_snapshots',
  'projects_docs_error_annotations',
  'projects_docs_publication_batches',
  'projects_docs_project_configs',
  'projects_software_entities',
  'projects_glossary_terms',
  'projects_plans',
  'projects_decisions',
  'projects_goals',
  'projects_project_members',
  'projects_project_teams',
  'projects_client_grants',
  'projects_initiative_projects',
  'projects_project_custom_field_values',
  'projects_project_repositories',
  'projects_project_sources',
  'projects_project_dependencies',
  'projects_project_billing',
  'projects_project_development_policies',
  'projects_github_project_configs',
  ...SIMPLE_PROJECT_ID_TABLES,
] as const

const SINGLETON_PROJECT_TABLES = new Set<string>([
  'projects_docs_project_configs',
  'projects_project_billing',
  'projects_project_development_policies',
  'projects_github_project_configs',
])

class DryRunRollback extends Error {
  constructor(readonly report: MergeReport) {
    super('DRY_RUN_ROLLBACK')
  }
}

function strongerRole(a: string, b: string): string {
  const rankA = ROLE_PRIORITY[a] ?? 0
  const rankB = ROLE_PRIORITY[b] ?? 0
  const best = rankA >= rankB ? a : b
  return best === 'member' ? 'editor' : best
}

async function countSourceRows(
  tx: Prisma.TransactionClient,
  tenantId: string,
  sourceIds: readonly string[],
  excludePreservedSingletonsForTargetId?: string
): Promise<Record<string, number>> {
  const counts: Record<string, number> = {}
  if (sourceIds.length === 0) return counts
  const idList = Prisma.join(sourceIds)
  for (const table of ALL_COUNTED_TABLES) {
    if (
      excludePreservedSingletonsForTargetId &&
      SINGLETON_PROJECT_TABLES.has(table)
    ) {
      const targetRows = await tx.$queryRaw<Array<{ count: bigint }>>(
        Prisma.sql`SELECT count(*)::bigint AS count FROM ${Prisma.raw(`"${table}"`)} WHERE tenant_id = ${tenantId} AND project_id = ${excludePreservedSingletonsForTargetId}`
      )
      if (Number(targetRows[0]?.count ?? 0n) > 0) continue
    }
    const rows = await tx.$queryRaw<Array<{ count: bigint }>>(
      Prisma.sql`SELECT count(*)::bigint AS count FROM ${Prisma.raw(`"${table}"`)} WHERE tenant_id = ${tenantId} AND project_id IN (${idList})`
    )
    const count = Number(rows[0]?.count ?? 0n)
    if (count > 0) counts[table] = count
  }
  const blockedDeps = await tx.$queryRaw<Array<{ count: bigint }>>(
    Prisma.sql`SELECT count(*)::bigint AS count FROM "projects_project_dependencies" WHERE tenant_id = ${tenantId} AND blocked_by_project_id IN (${idList})`
  )
  const blockedCount = Number(blockedDeps[0]?.count ?? 0n)
  if (blockedCount > 0) {
    counts['projects_project_dependencies.blocked_by_project_id'] = blockedCount
  }
  const templateSources = await tx.$queryRaw<Array<{ count: bigint }>>(
    Prisma.sql`SELECT count(*)::bigint AS count FROM "projects_project_templates" WHERE tenant_id = ${tenantId} AND source_project_id IN (${idList})`
  )
  const tplCount = Number(templateSources[0]?.count ?? 0n)
  if (tplCount > 0) {
    counts['projects_project_templates.source_project_id'] = tplCount
  }
  const triageRefs = await tx.$queryRaw<Array<{ count: bigint }>>(
    Prisma.sql`SELECT count(*)::bigint AS count FROM "projects_tenants" WHERE id = ${tenantId} AND triage_project_id IN (${idList})`
  )
  const triageCount = Number(triageRefs[0]?.count ?? 0n)
  if (triageCount > 0) {
    counts['projects_tenants.triage_project_id'] = triageCount
  }
  const pinSubjectRefs = await tx.$queryRaw<Array<{ count: bigint }>>(
    Prisma.sql`SELECT count(*)::bigint AS count FROM "projects_resource_pins" WHERE tenant_id = ${tenantId} AND subject_type = 'project' AND subject_id IN (${idList})`
  )
  const pinSubjectCount = Number(pinSubjectRefs[0]?.count ?? 0n)
  if (pinSubjectCount > 0) {
    counts['projects_resource_pins.subject_id'] = pinSubjectCount
  }
  const followerRefs = await tx.$queryRaw<Array<{ count: bigint }>>(
    Prisma.sql`SELECT count(*)::bigint AS count FROM "projects_followers" WHERE tenant_id = ${tenantId} AND subject_type = 'project' AND subject_id IN (${idList})`
  )
  const followerCount = Number(followerRefs[0]?.count ?? 0n)
  if (followerCount > 0) {
    counts['projects_followers.subject_id'] = followerCount
  }
  return counts
}

async function nextMonotonicProjectNumber(
  tx: Prisma.TransactionClient,
  tenantId: string,
  targetProjectId: string,
  targetKey: string,
  currentNext: number
): Promise<number> {
  const maxIssue = await tx.$queryRaw<Array<{ max_num: number | null }>>(
    Prisma.sql`SELECT MAX(number)::int AS max_num FROM "projects_issues" WHERE tenant_id = ${tenantId} AND project_id = ${targetProjectId}`
  )
  const prefixPattern = `${targetKey}-%`
  const maxAlias = await tx.$queryRaw<Array<{ max_num: number | null }>>(
    Prisma.sql`
      SELECT MAX(SUBSTRING(identifier FROM ${`^${targetKey}-([0-9]+)$`})::int) AS max_num
      FROM "projects_issue_identifier_aliases"
      WHERE tenant_id = ${tenantId} AND identifier LIKE ${prefixPattern}
    `
  )
  const maxIssuePrefix = await tx.$queryRaw<Array<{ max_num: number | null }>>(
    Prisma.sql`
      SELECT MAX(SUBSTRING(identifier FROM ${`^${targetKey}-([0-9]+)$`})::int) AS max_num
      FROM "projects_issues"
      WHERE tenant_id = ${tenantId} AND identifier LIKE ${prefixPattern}
    `
  )
  return Math.max(
    currentNext,
    (maxIssue[0]?.max_num ?? 0) + 1,
    (maxAlias[0]?.max_num ?? 0) + 1,
    (maxIssuePrefix[0]?.max_num ?? 0) + 1,
    1
  )
}

async function moveSingletonTable(
  tx: Prisma.TransactionClient,
  table:
    | 'projects_docs_project_configs'
    | 'projects_project_billing'
    | 'projects_project_development_policies'
    | 'projects_github_project_configs',
  tenantId: string,
  sourceId: string,
  targetId: string
) {
  const targetExists = await tx.$queryRaw<Array<{ count: bigint }>>(
    Prisma.sql`SELECT count(*)::bigint AS count FROM ${Prisma.raw(`"${table}"`)} WHERE tenant_id = ${tenantId} AND project_id = ${targetId}`
  )
  // Preserve colliding singleton configs on the archived source project rather than deleting them.
  if (Number(targetExists[0]?.count ?? 0n) === 0) {
    await tx.$executeRaw(
      Prisma.sql`UPDATE ${Prisma.raw(`"${table}"`)} SET project_id = ${targetId} WHERE tenant_id = ${tenantId} AND project_id = ${sourceId}`
    )
  }
}

export async function mergeCommCloudIntoProj(
  db: PrismaClient,
  options: MergeOptions
): Promise<MergeReport> {
  const sourceKeys = (options.sourceKeys ?? ['COMM', 'CLOUD']).map((k) =>
    k.toUpperCase()
  )
  const targetKey = (options.targetKey ?? 'PROJ').toUpperCase()
  const cloudKey = (options.cloudKey ?? 'CLOUD').toUpperCase()
  const nowSec = nowUnixSeconds()
  const nowDb = toDbUnixSeconds(nowSec)

  const runMerge = async (
    tx: Prisma.TransactionClient
  ): Promise<MergeReport> => {
    const tenants = await tx.tenant.findMany({
      where: options.organizationId
        ? { organizationId: options.organizationId }
        : undefined,
      orderBy: { id: 'asc' },
    })

    const tenantReports: TenantMergeReport[] = []

    for (const tenant of tenants) {
      const target = await tx.project.findFirst({
        where: { tenantId: tenant.id, key: targetKey },
      })
      if (!target) continue

      const sources = await tx.project.findMany({
        where: { tenantId: tenant.id, key: { in: sourceKeys } },
        orderBy: { key: 'asc' },
      })
      if (sources.length === 0) continue

      const sourceIds = sources.map((s) => s.id)
      const tableCountsBefore = await countSourceRows(tx, tenant.id, sourceIds)
      const movableCountsBefore = await countSourceRows(
        tx,
        tenant.id,
        sourceIds,
        target.id
      )

      // Lock target project row for monotonic issue allocation.
      await tx.$queryRaw(
        Prisma.sql`SELECT id FROM "projects_projects" WHERE id = ${target.id} FOR UPDATE`
      )
      const nextIssueNumberBefore = target.nextIssueNumber
      let nextNum = await nextMonotonicProjectNumber(
        tx,
        tenant.id,
        target.id,
        target.key,
        target.nextIssueNumber
      )

      const issuesMoved: IssueMoveRecord[] = []
      const docsPagesMoved: DocsMoveRecord[] = []
      let cloudPagesMarkedPrivate = 0
      let membersMerged = 0
      let membersDeduplicated = 0
      let teamsMerged = 0
      let teamsDeduplicated = 0

      // Pre-load target keys for collision avoidance.
      const existingDocKeys = new Set(
        (
          await tx.docsPage.findMany({
            where: { tenantId: tenant.id, projectId: target.id },
            select: { key: true },
          })
        ).map((row) => row.key)
      )
      const existingDocUnitKeys = new Set(
        (
          await tx.docsPage.findMany({
            where: {
              tenantId: tenant.id,
              projectId: target.id,
              unitKey: { not: null },
            },
            select: { unitKey: true },
          })
        )
          .map((row) => row.unitKey)
          .filter((v): v is string => v !== null)
      )
      const existingDocAliases = new Set(
        (
          await tx.docsAlias.findMany({
            where: { tenantId: tenant.id, projectId: target.id },
            select: { alias: true },
          })
        ).map((row) => row.alias)
      )
      const existingEntityKeys = new Set(
        (
          await tx.softwareEntity.findMany({
            where: { tenantId: tenant.id, projectId: target.id },
            select: { key: true },
          })
        ).map((row) => row.key)
      )
      const existingEntitySlugs = new Set(
        (
          await tx.softwareEntity.findMany({
            where: { tenantId: tenant.id, projectId: target.id },
            select: { slug: true },
          })
        )
          .map((row) => row.slug)
          .filter((v): v is string => v !== null)
      )
      const existingPlanKeys = new Set(
        (
          await tx.plan.findMany({
            where: { tenantId: tenant.id, projectId: target.id },
            select: { key: true },
          })
        ).map((row) => row.key)
      )
      const existingGoalKeys = new Set(
        (
          await tx.goal.findMany({
            where: { tenantId: tenant.id, projectId: target.id },
            select: { key: true },
          })
        )
          .map((row) => row.key)
          .filter((v): v is string => v !== null)
      )

      const maxDecisionRow = await tx.$queryRaw<Array<{ max_num: number | null }>>(
        Prisma.sql`SELECT MAX(number)::int AS max_num FROM "projects_decisions" WHERE tenant_id = ${tenant.id} AND project_id = ${target.id} AND plan_id IS NULL`
      )
      let nextDecisionNumber = (maxDecisionRow[0]?.max_num ?? 0) + 1

      for (const source of sources) {
        const prefixSlug = source.key.toLowerCase()
        const isCloudSource = source.key.toUpperCase() === cloudKey

        // 1. Move Releases before Issues to satisfy the composite FK
        //    (release_id, tenant_id, project_id) -> projects_releases(id, tenant_id, project_id)
        //    ON UPDATE CASCADE without letting CASCADE prematurely move issues before re-keying.
        const sourceIssuesWithReleases = await tx.issue.findMany({
          where: {
            tenantId: tenant.id,
            projectId: source.id,
            releaseId: { not: null },
          },
          select: { id: true, releaseId: true },
        })
        const issueReleaseMap = new Map<string, string>(
          sourceIssuesWithReleases
            .filter((row): row is { id: string; releaseId: string } =>
              Boolean(row.releaseId)
            )
            .map((row) => [row.id, row.releaseId])
        )
        if (issueReleaseMap.size > 0) {
          await clearProjectIssueReleasesInTx(tx, tenant.id, [
            ...issueReleaseMap.keys(),
          ])
        }
        await tx.$executeRaw(
          Prisma.sql`UPDATE "projects_releases" SET project_id = ${target.id} WHERE tenant_id = ${tenant.id} AND project_id = ${source.id}`
        )

        // Move Issues with monotonic target numbering & alias preservation.
        const sourceIssues = await tx.issue.findMany({
          where: { tenantId: tenant.id, projectId: source.id },
          orderBy: [{ number: 'asc' }, { createdAt: 'asc' }, { id: 'asc' }],
          select: { id: true, identifier: true, number: true },
        })
        for (const issue of sourceIssues) {
          const newNumber = nextNum++
          const newIdentifier = `${target.key}-${newNumber}`
          const restoredReleaseId = issueReleaseMap.get(issue.id)
          await rekeyMovedProjectIssueInTx(tx, {
            tenantId: tenant.id,
            issueId: issue.id,
            fromIdentifier: issue.identifier,
            toProjectId: target.id,
            toNumber: newNumber,
            toIdentifier: newIdentifier,
            ...(restoredReleaseId ? { releaseId: restoredReleaseId } : {}),
            actorId: 'merge-comm-cloud-into-proj',
            now: nowDb,
          })
          issuesMoved.push({
            issueId: issue.id,
            fromIdentifier: issue.identifier,
            toIdentifier: newIdentifier,
            fromProjectKey: source.key,
          })
        }

        // 2. Move SoftwareEntities (dedup key/slug before DocsPages reference them).
        const sourceEntities = await tx.softwareEntity.findMany({
          where: { tenantId: tenant.id, projectId: source.id },
          orderBy: { id: 'asc' },
          select: { id: true, key: true, slug: true },
        })
        for (const entity of sourceEntities) {
          let nextKey = entity.key
          if (existingEntityKeys.has(nextKey)) {
            nextKey = `${prefixSlug}-${entity.key}`
            let suffix = 2
            while (existingEntityKeys.has(nextKey)) {
              nextKey = `${prefixSlug}-${entity.key}-${suffix++}`
            }
          }
          existingEntityKeys.add(nextKey)

          let nextSlug = entity.slug
          if (nextSlug && existingEntitySlugs.has(nextSlug)) {
            nextSlug = `${prefixSlug}-${nextSlug}`
            let suffix = 2
            while (existingEntitySlugs.has(nextSlug)) {
              nextSlug = `${prefixSlug}-${entity.slug}-${suffix++}`
            }
          }
          if (nextSlug) existingEntitySlugs.add(nextSlug)

          await tx.softwareEntity.update({
            where: { id: entity.id },
            data: {
              projectId: target.id,
              key: nextKey,
              ...(nextSlug !== entity.slug ? { slug: nextSlug } : {}),
              updatedAt: nowDb,
            },
          })
        }

        // 3. Move DocsPages, mark Cloud-only pages private (internal), keep aliases resolving.
        const sourcePages = await tx.docsPage.findMany({
          where: { tenantId: tenant.id, projectId: source.id },
          orderBy: { id: 'asc' },
          select: {
            id: true,
            key: true,
            unitKey: true,
            visibility: true,
            audience: true,
          },
        })
        for (const page of sourcePages) {
          let nextKey = page.key
          if (existingDocKeys.has(nextKey)) {
            nextKey = `${prefixSlug}/${page.key}`
            let suffix = 2
            while (existingDocKeys.has(nextKey)) {
              nextKey = `${prefixSlug}/${page.key}-${suffix++}`
            }
          }
          existingDocKeys.add(nextKey)

          let nextUnitKey = page.unitKey
          if (nextUnitKey && existingDocUnitKeys.has(nextUnitKey)) {
            nextUnitKey = `${prefixSlug}:${nextUnitKey}`
            let suffix = 2
            while (existingDocUnitKeys.has(nextUnitKey)) {
              nextUnitKey = `${prefixSlug}:${page.unitKey}:${suffix++}`
            }
          }
          if (nextUnitKey) existingDocUnitKeys.add(nextUnitKey)

          await tx.docsPage.update({
            where: { id: page.id },
            data: {
              projectId: target.id,
              key: nextKey,
              ...(nextUnitKey !== page.unitKey ? { unitKey: nextUnitKey } : {}),
              ...(isCloudSource
                ? { visibility: 'internal', audience: 'internal' }
                : {}),
              updatedAt: nowDb,
            },
          })

          if (isCloudSource) {
            cloudPagesMarkedPrivate++
            await tx.docsSection.updateMany({
              where: { tenantId: tenant.id, pageId: page.id },
              data: { visibility: 'internal', projectId: target.id },
            })
            await tx.docsPageRelease.updateMany({
              where: { tenantId: tenant.id, pageId: page.id },
              data: { visibility: 'internal', projectId: target.id },
            })
          }

          // Preserve project-prefixed alias (and old page key if unused on target)
          // without ever shadowing an existing target page key.
          const candidateAliases = [
            ...(nextKey !== page.key ? [page.key] : []),
            `${prefixSlug}/${page.key}`,
          ]
          for (const alias of candidateAliases) {
            if (
              !existingDocKeys.has(alias) &&
              !existingDocAliases.has(alias) &&
              alias !== nextKey
            ) {
              existingDocAliases.add(alias)
              await tx.docsAlias.create({
                data: {
                  id: generateId('docsAlias'),
                  tenantId: tenant.id,
                  projectId: target.id,
                  alias,
                  pageId: page.id,
                  createdAt: nowDb,
                },
              })
            }
          }

          docsPagesMoved.push({
            pageId: page.id,
            fromProjectKey: source.key,
            fromKey: page.key,
            toKey: nextKey,
            markedPrivate: isCloudSource,
          })
        }

        // Move remaining Docs sections/publications/aliases/baselines/snapshots/annotations/batches.
        await tx.docsSection.updateMany({
          where: { tenantId: tenant.id, projectId: source.id },
          data: { projectId: target.id },
        })
        await tx.docsPageRelease.updateMany({
          where: { tenantId: tenant.id, projectId: source.id },
          data: { projectId: target.id },
        })

        const sourceAliases = await tx.docsAlias.findMany({
          where: { tenantId: tenant.id, projectId: source.id },
          select: { id: true, alias: true },
        })
        for (const aliasRow of sourceAliases) {
          if (existingDocAliases.has(aliasRow.alias)) {
            await tx.docsAlias.delete({ where: { id: aliasRow.id } })
          } else {
            existingDocAliases.add(aliasRow.alias)
            await tx.docsAlias.update({
              where: { id: aliasRow.id },
              data: { projectId: target.id },
            })
          }
        }

        // Baselines keep their entries: a tag the target already uses gets the
        // source prefix, the same way error annotation codes do.
        const existingBaselineTags = new Set(
          (
            await tx.docsBaseline.findMany({
              where: { tenantId: tenant.id, projectId: target.id },
              select: { tag: true },
            })
          ).map((row) => row.tag)
        )
        const sourceBaselines = await tx.docsBaseline.findMany({
          where: { tenantId: tenant.id, projectId: source.id },
          orderBy: { id: 'asc' },
          select: { id: true, tag: true },
        })
        for (const baseline of sourceBaselines) {
          let nextTag = baseline.tag
          if (existingBaselineTags.has(nextTag)) {
            nextTag = `${prefixSlug}:${baseline.tag}`
            let suffix = 2
            while (existingBaselineTags.has(nextTag)) {
              nextTag = `${prefixSlug}:${baseline.tag}-${suffix++}`
            }
          }
          existingBaselineTags.add(nextTag)
          await tx.docsBaseline.update({
            where: { id: baseline.id },
            data: { projectId: target.id, tag: nextTag },
          })
        }
        // Deduplicate the remaining unique docs auxiliary tables.
        await tx.$executeRaw(
          Prisma.sql`
            DELETE FROM "projects_docs_collector_snapshots" s
            WHERE s.tenant_id = ${tenant.id} AND s.project_id = ${source.id}
              AND EXISTS (
                SELECT 1 FROM "projects_docs_collector_snapshots" t
                WHERE t.tenant_id = s.tenant_id AND t.project_id = ${target.id}
                  AND t.source_id = s.source_id AND t.collector_key = s.collector_key AND t.source_path = s.source_path
              )
          `
        )
        await tx.$executeRaw(
          Prisma.sql`UPDATE "projects_docs_collector_snapshots" SET project_id = ${target.id} WHERE tenant_id = ${tenant.id} AND project_id = ${source.id}`
        )
        const existingErrorCodes = new Set(
          (
            await tx.docsErrorAnnotation.findMany({
              where: { tenantId: tenant.id, projectId: target.id },
              select: { code: true },
            })
          ).map((row) => row.code)
        )
        const sourceErrorAnnotations = await tx.docsErrorAnnotation.findMany({
          where: { tenantId: tenant.id, projectId: source.id },
          orderBy: { id: 'asc' },
          select: { id: true, code: true },
        })
        for (const annotation of sourceErrorAnnotations) {
          let nextCode = annotation.code
          if (existingErrorCodes.has(nextCode)) {
            nextCode = `${prefixSlug}:${annotation.code}`
            let suffix = 2
            while (existingErrorCodes.has(nextCode)) {
              nextCode = `${prefixSlug}:${annotation.code}-${suffix++}`
            }
          }
          existingErrorCodes.add(nextCode)
          await tx.docsErrorAnnotation.update({
            where: { id: annotation.id },
            data: {
              projectId: target.id,
              ...(nextCode !== annotation.code
                ? { code: nextCode, updatedAt: nowDb }
                : {}),
            },
          })
        }
        await tx.$executeRaw(
          Prisma.sql`
            DELETE FROM "projects_docs_publication_batches" s
            WHERE s.tenant_id = ${tenant.id} AND s.project_id = ${source.id}
              AND EXISTS (
                SELECT 1 FROM "projects_docs_publication_batches" t
                WHERE t.tenant_id = s.tenant_id AND t.project_id = ${target.id} AND t.batch_id = s.batch_id
              )
          `
        )
        await tx.$executeRaw(
          Prisma.sql`UPDATE "projects_docs_publication_batches" SET project_id = ${target.id} WHERE tenant_id = ${tenant.id} AND project_id = ${source.id}`
        )

        // 4. Move Plans, Decisions, Goals, GlossaryTerms.
        const sourcePlans = await tx.plan.findMany({
          where: { tenantId: tenant.id, projectId: source.id },
          orderBy: { id: 'asc' },
          select: { id: true, key: true },
        })
        for (const plan of sourcePlans) {
          let nextKey = plan.key
          if (existingPlanKeys.has(nextKey)) {
            nextKey = `${prefixSlug}-${plan.key}`
            let suffix = 2
            while (existingPlanKeys.has(nextKey)) {
              nextKey = `${prefixSlug}-${plan.key}-${suffix++}`
            }
          }
          existingPlanKeys.add(nextKey)
          await tx.plan.update({
            where: { id: plan.id },
            data: { projectId: target.id, key: nextKey, updatedAt: nowDb },
          })
        }

        const sourceProjectDecisions = await tx.decision.findMany({
          where: { tenantId: tenant.id, projectId: source.id, planId: null },
          orderBy: [{ number: 'asc' }, { id: 'asc' }],
          select: { id: true },
        })
        for (const decision of sourceProjectDecisions) {
          await tx.decision.update({
            where: { id: decision.id },
            data: { projectId: target.id, number: nextDecisionNumber++ },
          })
        }
        await tx.decision.updateMany({
          where: { tenantId: tenant.id, projectId: source.id },
          data: { projectId: target.id },
        })

        const sourceGoals = await tx.goal.findMany({
          where: { tenantId: tenant.id, projectId: source.id },
          orderBy: { id: 'asc' },
          select: { id: true, key: true },
        })
        for (const goal of sourceGoals) {
          let nextKey = goal.key
          if (nextKey && existingGoalKeys.has(nextKey)) {
            nextKey = `${prefixSlug}-${nextKey}`
            let suffix = 2
            while (existingGoalKeys.has(nextKey)) {
              nextKey = `${prefixSlug}-${goal.key}-${suffix++}`
            }
          }
          if (nextKey) existingGoalKeys.add(nextKey)
          await tx.goal.update({
            where: { id: goal.id },
            data: {
              projectId: target.id,
              ...(nextKey !== goal.key ? { key: nextKey } : {}),
              updatedAt: nowDb,
            },
          })
        }

        const existingGlossaryKeys = new Set(
          (
            await tx.glossaryTerm.findMany({
              where: { tenantId: tenant.id, projectId: target.id },
              select: { context: true, term: true },
            })
          ).map((row) => `${row.context}\0${row.term}`)
        )
        const sourceGlossaryTerms = await tx.glossaryTerm.findMany({
          where: { tenantId: tenant.id, projectId: source.id },
          orderBy: { id: 'asc' },
          select: { id: true, context: true, term: true },
        })
        for (const term of sourceGlossaryTerms) {
          let nextContext = term.context
          if (existingGlossaryKeys.has(`${nextContext}\0${term.term}`)) {
            const baseContext = term.context
              ? `${prefixSlug}/${term.context}`
              : prefixSlug
            nextContext = baseContext
            let suffix = 2
            while (existingGlossaryKeys.has(`${nextContext}\0${term.term}`)) {
              nextContext = `${baseContext}-${suffix++}`
            }
          }
          existingGlossaryKeys.add(`${nextContext}\0${term.term}`)
          await tx.glossaryTerm.update({
            where: { id: term.id },
            data: {
              projectId: target.id,
              ...(nextContext !== term.context
                ? { context: nextContext, updatedAt: nowDb }
                : {}),
            },
          })
        }

        // 5. Merge unified ProjectMember roster (dedup by userId & membershipId, keep strongest role).
        const sourceMembers = await tx.projectMember.findMany({
          where: { tenantId: tenant.id, projectId: source.id },
          orderBy: { id: 'asc' },
        })
        for (const member of sourceMembers) {
          const matchClauses = [
            ...(member.userId ? [{ userId: member.userId }] : []),
            ...(member.membershipId
              ? [{ membershipId: member.membershipId }]
              : []),
          ]
          const matches =
            matchClauses.length > 0
              ? await tx.projectMember.findMany({
                  where: {
                    tenantId: tenant.id,
                    projectId: target.id,
                    OR: matchClauses,
                  },
                  orderBy: { id: 'asc' },
                })
              : []
          if (matches.length > 0) {
            const primary = matches[0]!
            let bestRole = strongerRole(primary.role, member.role)
            let mergedUserId = primary.userId ?? member.userId
            let mergedMembershipId = primary.membershipId ?? member.membershipId
            for (const extra of matches.slice(1)) {
              bestRole = strongerRole(bestRole, extra.role)
              mergedUserId = mergedUserId ?? extra.userId
              mergedMembershipId = mergedMembershipId ?? extra.membershipId
              await tx.projectMember.delete({ where: { id: extra.id } })
            }
            await tx.projectMember.delete({ where: { id: member.id } })
            if (
              bestRole !== primary.role ||
              mergedUserId !== primary.userId ||
              mergedMembershipId !== primary.membershipId
            ) {
              await tx.projectMember.update({
                where: { id: primary.id },
                data: {
                  role: bestRole,
                  userId: mergedUserId,
                  membershipId: mergedMembershipId,
                },
              })
            }
            membersDeduplicated++
          } else {
            await tx.projectMember.update({
              where: { id: member.id },
              data: { projectId: target.id },
            })
            membersMerged++
          }
        }

        // 6. Merge ProjectTeam links (dedup by teamId, preserve single lead team invariant).
        const hasLeadTeam = Boolean(
          await tx.projectTeam.findFirst({
            where: { tenantId: tenant.id, projectId: target.id, role: 'lead' },
            select: { id: true },
          })
        )
        let targetHasLeadTeam = hasLeadTeam
        const sourceTeams = await tx.projectTeam.findMany({
          where: { tenantId: tenant.id, projectId: source.id },
          orderBy: { id: 'asc' },
        })
        for (const teamLink of sourceTeams) {
          const existing = await tx.projectTeam.findFirst({
            where: {
              tenantId: tenant.id,
              projectId: target.id,
              teamId: teamLink.teamId,
            },
          })
          if (existing) {
            await tx.projectTeam.delete({ where: { id: teamLink.id } })
            teamsDeduplicated++
          } else {
            const nextRole =
              teamLink.role === 'lead' && targetHasLeadTeam
                ? 'contributor'
                : teamLink.role
            if (nextRole === 'lead') targetHasLeadTeam = true
            await tx.projectTeam.update({
              where: { id: teamLink.id },
              data: { projectId: target.id, role: nextRole },
            })
            teamsMerged++
          }
        }

        // 7. Deduplicate join/config tables with project_id unique constraints.
        await tx.$executeRaw(
          Prisma.sql`
            DELETE FROM "projects_client_grants" s
            WHERE s.tenant_id = ${tenant.id} AND s.project_id = ${source.id}
              AND EXISTS (
                SELECT 1 FROM "projects_client_grants" t
                WHERE t.tenant_id = s.tenant_id AND t.project_id = ${target.id} AND t.user_id = s.user_id
              )
          `
        )
        await tx.$executeRaw(
          Prisma.sql`UPDATE "projects_client_grants" SET project_id = ${target.id} WHERE tenant_id = ${tenant.id} AND project_id = ${source.id}`
        )

        await tx.$executeRaw(
          Prisma.sql`
            DELETE FROM "projects_initiative_projects" s
            WHERE s.tenant_id = ${tenant.id} AND s.project_id = ${source.id}
              AND EXISTS (
                SELECT 1 FROM "projects_initiative_projects" t
                WHERE t.tenant_id = s.tenant_id AND t.project_id = ${target.id} AND t.initiative_id = s.initiative_id
              )
          `
        )
        await tx.$executeRaw(
          Prisma.sql`UPDATE "projects_initiative_projects" SET project_id = ${target.id} WHERE tenant_id = ${tenant.id} AND project_id = ${source.id}`
        )

        await tx.$executeRaw(
          Prisma.sql`
            DELETE FROM "projects_project_custom_field_values" s
            WHERE s.tenant_id = ${tenant.id} AND s.project_id = ${source.id}
              AND EXISTS (
                SELECT 1 FROM "projects_project_custom_field_values" t
                WHERE t.tenant_id = s.tenant_id AND t.project_id = ${target.id} AND t.field_id = s.field_id
              )
          `
        )
        await tx.$executeRaw(
          Prisma.sql`UPDATE "projects_project_custom_field_values" SET project_id = ${target.id} WHERE tenant_id = ${tenant.id} AND project_id = ${source.id}`
        )

        await tx.$executeRaw(
          Prisma.sql`
            DELETE FROM "projects_project_repositories" s
            WHERE s.tenant_id = ${tenant.id} AND s.project_id = ${source.id}
              AND EXISTS (
                SELECT 1 FROM "projects_project_repositories" t
                WHERE t.tenant_id = s.tenant_id AND t.project_id = ${target.id} AND t.repository_id = s.repository_id
              )
          `
        )
        await tx.$executeRaw(
          Prisma.sql`UPDATE "projects_project_repositories" SET project_id = ${target.id} WHERE tenant_id = ${tenant.id} AND project_id = ${source.id}`
        )

        // Preserve all project sources by disambiguating colliding keys instead of deleting
        // so observations and collector snapshots remain intact.
        const existingSourceKeys = new Set(
          (
            await tx.projectSource.findMany({
              where: { tenantId: tenant.id, projectId: target.id },
              select: { key: true },
            })
          ).map((row) => row.key)
        )
        const sourceProjectSources = await tx.projectSource.findMany({
          where: { tenantId: tenant.id, projectId: source.id },
          orderBy: { id: 'asc' },
          select: { id: true, key: true },
        })
        for (const projectSource of sourceProjectSources) {
          let nextKey = projectSource.key
          if (existingSourceKeys.has(nextKey)) {
            nextKey = `${prefixSlug}-${projectSource.key}`
            let suffix = 2
            while (existingSourceKeys.has(nextKey)) {
              nextKey = `${prefixSlug}-${projectSource.key}-${suffix++}`
            }
          }
          existingSourceKeys.add(nextKey)
          await tx.projectSource.update({
            where: { id: projectSource.id },
            data: {
              projectId: target.id,
              ...(nextKey !== projectSource.key ? { key: nextKey } : {}),
            },
          })
        }

        // Dependencies: drop self-edges & duplicates on both sides.
        await tx.$executeRaw(
          Prisma.sql`
            DELETE FROM "projects_project_dependencies"
            WHERE tenant_id = ${tenant.id}
              AND ((project_id = ${source.id} AND blocked_by_project_id = ${target.id})
                OR (project_id = ${target.id} AND blocked_by_project_id = ${source.id}))
          `
        )
        await tx.$executeRaw(
          Prisma.sql`
            DELETE FROM "projects_project_dependencies" s
            WHERE s.tenant_id = ${tenant.id} AND s.project_id = ${source.id}
              AND EXISTS (
                SELECT 1 FROM "projects_project_dependencies" t
                WHERE t.tenant_id = s.tenant_id AND t.project_id = ${target.id} AND t.blocked_by_project_id = s.blocked_by_project_id
              )
          `
        )
        await tx.$executeRaw(
          Prisma.sql`UPDATE "projects_project_dependencies" SET project_id = ${target.id} WHERE tenant_id = ${tenant.id} AND project_id = ${source.id}`
        )
        await tx.$executeRaw(
          Prisma.sql`
            DELETE FROM "projects_project_dependencies" s
            WHERE s.tenant_id = ${tenant.id} AND s.blocked_by_project_id = ${source.id}
              AND EXISTS (
                SELECT 1 FROM "projects_project_dependencies" t
                WHERE t.tenant_id = s.tenant_id AND t.project_id = s.project_id AND t.blocked_by_project_id = ${target.id}
              )
          `
        )
        await tx.$executeRaw(
          Prisma.sql`UPDATE "projects_project_dependencies" SET blocked_by_project_id = ${target.id} WHERE tenant_id = ${tenant.id} AND blocked_by_project_id = ${source.id}`
        )

        // 8. Singleton project tables.
        await moveSingletonTable(
          tx,
          'projects_docs_project_configs',
          tenant.id,
          source.id,
          target.id
        )
        await moveSingletonTable(
          tx,
          'projects_project_billing',
          tenant.id,
          source.id,
          target.id
        )
        await moveSingletonTable(
          tx,
          'projects_project_development_policies',
          tenant.id,
          source.id,
          target.id
        )
        await moveSingletonTable(
          tx,
          'projects_github_project_configs',
          tenant.id,
          source.id,
          target.id
        )

        // 9. Remaining straightforward project_id tables & template source references.
        for (const table of SIMPLE_PROJECT_ID_TABLES) {
          await tx.$executeRaw(
            Prisma.sql`UPDATE ${Prisma.raw(`"${table}"`)} SET project_id = ${target.id} WHERE tenant_id = ${tenant.id} AND project_id = ${source.id}`
          )
        }
        await tx.$executeRaw(
          Prisma.sql`UPDATE "projects_project_templates" SET source_project_id = ${target.id} WHERE tenant_id = ${tenant.id} AND source_project_id = ${source.id}`
        )
        await tx.$executeRaw(
          Prisma.sql`UPDATE "projects_tenants" SET triage_project_id = ${target.id} WHERE id = ${tenant.id} AND triage_project_id = ${source.id}`
        )

        // 9b. Re-point polymorphic project references (deduplicating exact unique collisions first).
        await tx.$executeRaw(
          Prisma.sql`UPDATE "projects_resource_pins" SET subject_id = ${target.id} WHERE tenant_id = ${tenant.id} AND subject_type = 'project' AND subject_id = ${source.id}`
        )
        await tx.$executeRaw(
          Prisma.sql`UPDATE "projects_resource_pins" SET target_id = ${target.id} WHERE tenant_id = ${tenant.id} AND target_type = 'project' AND target_id = ${source.id}`
        )
        await tx.$executeRaw(
          Prisma.sql`
            DELETE FROM "projects_followers" s
            WHERE s.tenant_id = ${tenant.id} AND s.subject_type = 'project' AND s.subject_id = ${source.id}
              AND EXISTS (
                SELECT 1 FROM "projects_followers" t
                WHERE t.tenant_id = s.tenant_id AND t.subject_type = 'project' AND t.subject_id = ${target.id} AND t.user_id = s.user_id
              )
          `
        )
        await tx.$executeRaw(
          Prisma.sql`UPDATE "projects_followers" SET subject_id = ${target.id} WHERE tenant_id = ${tenant.id} AND subject_type = 'project' AND subject_id = ${source.id}`
        )
        await tx.$executeRaw(
          Prisma.sql`
            DELETE FROM "projects_software_entity_links" s
            WHERE s.tenant_id = ${tenant.id} AND s.subject_type = 'project' AND s.subject_id = ${source.id}
              AND EXISTS (
                SELECT 1 FROM "projects_software_entity_links" t
                WHERE t.entity_id = s.entity_id AND t.subject_type = 'project' AND t.subject_id = ${target.id} AND t.relation = s.relation
              )
          `
        )
        await tx.$executeRaw(
          Prisma.sql`UPDATE "projects_software_entity_links" SET subject_id = ${target.id} WHERE tenant_id = ${tenant.id} AND subject_type = 'project' AND subject_id = ${source.id}`
        )
        await tx.$executeRaw(
          Prisma.sql`
            DELETE FROM "projects_decision_references" s
            WHERE s.tenant_id = ${tenant.id} AND s.target_type = 'project' AND s.target_id = ${source.id}
              AND EXISTS (
                SELECT 1 FROM "projects_decision_references" t
                WHERE t.decision_id = s.decision_id AND t.target_type = 'project' AND t.target_id = ${target.id} AND t.target_block_id = s.target_block_id AND t.relation = s.relation
              )
          `
        )
        await tx.$executeRaw(
          Prisma.sql`UPDATE "projects_decision_references" SET target_id = ${target.id} WHERE tenant_id = ${tenant.id} AND target_type = 'project' AND target_id = ${source.id}`
        )
        await tx.$executeRaw(
          Prisma.sql`
            DELETE FROM "projects_plan_associations" s
            WHERE s.tenant_id = ${tenant.id} AND s.target_type = 'project' AND s.target_id = ${source.id}
              AND EXISTS (
                SELECT 1 FROM "projects_plan_associations" t
                WHERE t.plan_id = s.plan_id AND t.target_type = 'project' AND t.target_id = ${target.id} AND t.relation = s.relation
              )
          `
        )
        await tx.$executeRaw(
          Prisma.sql`UPDATE "projects_plan_associations" SET target_id = ${target.id} WHERE tenant_id = ${tenant.id} AND target_type = 'project' AND target_id = ${source.id}`
        )
        await tx.$executeRaw(
          Prisma.sql`
            DELETE FROM "projects_docs_page_links" s
            WHERE s.tenant_id = ${tenant.id} AND s.target_type = 'project' AND s.target_id = ${source.id}
              AND EXISTS (
                SELECT 1 FROM "projects_docs_page_links" t
                WHERE t.page_id = s.page_id AND t.target_type = 'project' AND t.target_id = ${target.id} AND t.relation = s.relation
              )
          `
        )
        await tx.$executeRaw(
          Prisma.sql`UPDATE "projects_docs_page_links" SET target_id = ${target.id} WHERE tenant_id = ${tenant.id} AND target_type = 'project' AND target_id = ${source.id}`
        )
        await tx.$executeRaw(
          Prisma.sql`
            DELETE FROM "projects_custom_module_links" s
            WHERE s.tenant_id = ${tenant.id} AND s.target_type = 'project' AND s.target_id = ${source.id}
              AND EXISTS (
                SELECT 1 FROM "projects_custom_module_links" t
                WHERE t.source_record_id = s.source_record_id AND t.target_type = 'project' AND t.target_id = ${target.id} AND t.relation = s.relation
              )
          `
        )
        await tx.$executeRaw(
          Prisma.sql`UPDATE "projects_custom_module_links" SET target_id = ${target.id} WHERE tenant_id = ${tenant.id} AND target_type = 'project' AND target_id = ${source.id}`
        )
        await tx.$executeRaw(
          Prisma.sql`UPDATE "projects_notifications" SET subject_id = ${target.id} WHERE tenant_id = ${tenant.id} AND subject_type = 'project' AND subject_id = ${source.id}`
        )
        await tx.$executeRaw(
          Prisma.sql`UPDATE "projects_verifications" SET subject_id = ${target.id} WHERE tenant_id = ${tenant.id} AND subject_type = 'project' AND subject_id = ${source.id}`
        )
      }

      // 10. Sync target project monotonic counter & sequence only when work moved.
      const hadMovableWork =
        nextNum !== nextIssueNumberBefore ||
        Object.keys(movableCountsBefore).length > 0
      if (hadMovableWork) {
        await tx.project.update({
          where: { id: target.id },
          data: { nextIssueNumber: nextNum, updatedAt: nowDb },
        })
        await tx.$executeRaw(
          Prisma.sql`
            UPDATE "projects_issue_sequences"
            SET next_number = GREATEST(next_number, ${nextNum})
            WHERE tenant_id = ${tenant.id} AND prefix = ${target.key}
          `
        )
      }

      // 11. Archive empty source projects.
      const archivedSourceKeys: string[] = []
      for (const source of sources) {
        if (source.archivedAt === null) {
          await tx.project.update({
            where: { id: source.id },
            data: { archivedAt: nowDb, updatedAt: nowDb },
          })
          archivedSourceKeys.push(source.key)
        }
      }

      const tableCountsAfter = await countSourceRows(
        tx,
        tenant.id,
        sourceIds,
        target.id
      )
      tenantReports.push({
        tenantId: tenant.id,
        organizationId: tenant.organizationId,
        targetProject: { id: target.id, key: target.key, name: target.name },
        sourceProjects: sources.map((s) => ({
          id: s.id,
          key: s.key,
          name: s.name,
          wasArchived: s.archivedAt !== null,
        })),
        issuesMoved,
        docsPagesMoved,
        cloudPagesMarkedPrivate,
        membersMerged,
        membersDeduplicated,
        teamsMerged,
        teamsDeduplicated,
        tableCountsBefore,
        tableCountsAfter,
        archivedSourceKeys,
        nextIssueNumberBefore,
        nextIssueNumberAfter: nextNum,
      })
    }

    const report: MergeReport = {
      mode: options.apply ? 'apply' : 'dry-run',
      tenants: tenantReports,
    }
    if (!options.apply) {
      throw new DryRunRollback(report)
    }
    return report
  }

  try {
    return await db.$transaction(runMerge, { timeout: 60_000 })
  } catch (error) {
    if (error instanceof DryRunRollback) {
      return error.report
    }
    throw error
  }
}

function parseCliArgs(argv: readonly string[]): MergeOptions {
  let apply = false
  let organizationId: string | undefined
  let sourceKeys: string[] | undefined
  let targetKey: string | undefined
  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i]
    if (arg === '--apply') apply = true
    else if (arg === '--dry-run') apply = false
    else if (arg === '--organization' && argv[i + 1]) {
      organizationId = argv[++i]
    } else if (arg === '--source-keys' && argv[i + 1]) {
      sourceKeys = argv[++i]!.split(',').map((k) => k.trim()).filter(Boolean)
    } else if (arg === '--target-key' && argv[i + 1]) {
      targetKey = argv[++i]!.trim()
    }
  }
  return { apply, organizationId, sourceKeys, targetKey }
}

const isDirectExecution =
  process.argv[1] !== undefined &&
  fileURLToPath(import.meta.url) === process.argv[1]

if (isDirectExecution) {
  const options = parseCliArgs(process.argv.slice(2))
  const dbUrl = process.env.PROJECTS_DATABASE_URL ?? ''
  const host = (() => {
    try {
      return new URL(dbUrl).hostname
    } catch {
      return 'unknown'
    }
  })()
  console.log(
    JSON.stringify({
      script: 'merge-comm-cloud-into-proj',
      mode: options.apply ? 'apply' : 'dry-run',
      databaseHost: host,
      organizationId: options.organizationId ?? 'all',
    })
  )
  const { prisma } = await import('../db/index.js')
  try {
    const report = await mergeCommCloudIntoProj(prisma, options)
    console.log(JSON.stringify(report, null, 2))
  } finally {
    await prisma.$disconnect()
  }
}
