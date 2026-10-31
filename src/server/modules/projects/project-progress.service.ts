import {
  PROJECT_PROGRESS_SCHEMA_VERSION,
  type ProgressDimension,
  type ProgressDrilldownItem,
  type ProjectProgress,
  type ProjectProgressDrilldown,
  type ProjectProgressHistory,
} from '@876/projects/project-progress'
import { Prisma } from '../../db/generated/prisma/client.js'
import { prisma } from '../../db/index.js'
import { getError, type ProjectsError } from '../../http/errors.js'
import { nowUnixSeconds } from '../../platform/timestamps.js'

/**
 * Derived Project progress. Nothing here is stored or editable: every number is
 * computed from Issues, Runs, Verification, Documentation obligations and docs
 * units. Summary and drilldown share the bucket definitions below, so a list
 * always matches the count it explains.
 *
 * Callers: the Project overview now; status-update snapshots and Initiative
 * rollups later. Use `getProjectProgressMany` for more than one Project.
 */

/** Projects per query round; keeps `ANY($ids)` lists and result sets bounded. */
const PROGRESS_CHUNK = 500

type WorkBucket = 'completed' | 'started' | 'notStarted' | 'canceled'

const WORK_BUCKET_BY_CATEGORY: Record<string, WorkBucket> = {
  completed: 'completed',
  started: 'started',
  backlog: 'notStarted',
  unstarted: 'notStarted',
  canceled: 'canceled',
}
const workBucket = (category: string | undefined): WorkBucket =>
  (category && WORK_BUCKET_BY_CATEGORY[category]) || 'notStarted'
const categoriesFor = (bucket: WorkBucket) =>
  Object.entries(WORK_BUCKET_BY_CATEGORY)
    .filter(([, value]) => value === bucket)
    .map(([key]) => key)

/** Canceled Runs are excluded from every bucket. */
const RUN_BUCKET_STATUSES = {
  active: [
    'proposed',
    'planning',
    'ready',
    'implementing',
    'verifying',
    'blocked',
  ],
  completed: ['completed'],
  failed: ['failed'],
} as const

/** Shared by Verification checks and acceptance criteria. */
const EVIDENCE_BUCKET_STATUSES = {
  verified: ['passed', 'waived'],
  pending: ['pending'],
  failed: ['failed'],
} as const
const CHECK_SKIPPED = ['skipped']

const OBLIGATION_BUCKET_STATUSES = {
  current: ['fulfilled'],
  pending: ['pending', 'rejected'],
} as const
/** A docs unit is current only once verified; stub, draft, stale or unset all still need work. */
const DOCS_CURRENT_STATUS = 'verified'

const bucketOf = <T extends Record<string, readonly string[]>>(
  buckets: T,
  status: string
): keyof T | null =>
  (Object.keys(buckets) as (keyof T)[]).find((key) =>
    buckets[key]!.includes(status)
  ) ?? null

type Accumulator = ProjectProgress
const empty = (projectId: string, generatedAt: number): Accumulator => ({
  object: 'projects.project-progress',
  schemaVersion: PROJECT_PROGRESS_SCHEMA_VERSION,
  projectId,
  generatedAt,
  work: {
    total: 0,
    completed: 0,
    started: 0,
    notStarted: 0,
    canceled: 0,
    countRatio: null,
    estimate: { total: 0, completed: 0, unestimated: 0, ratio: null },
  },
  runs: { active: 0, completed: 0, failed: 0 },
  verification: {
    verified: 0,
    pending: 0,
    failed: 0,
    checks: { verified: 0, pending: 0, failed: 0, skipped: 0 },
    criteria: { verified: 0, pending: 0, failed: 0 },
  },
  documentation: { current: 0, pending: 0 },
})

type EvidenceRow = { project_id: string; status: string; n: number }

async function progressChunk(
  tenantId: string,
  projectIds: string[],
  generatedAt: number
): Promise<ProjectProgress[]> {
  const [issues, states, runs, checks, criteria, obligations, pages] =
    await Promise.all([
      prisma.issue.groupBy({
        by: ['projectId', 'workflowStateId'],
        where: { tenantId, projectId: { in: projectIds }, deletedAt: null },
        _count: { _all: true, estimate: true },
        _sum: { estimate: true },
      }),
      prisma.workflowState.findMany({
        where: { tenantId },
        select: { id: true, category: true },
      }),
      prisma.run.groupBy({
        by: ['projectId', 'status'],
        where: { tenantId, projectId: { in: projectIds } },
        _count: { _all: true },
      }),
      prisma.$queryRaw<EvidenceRow[]>`
        SELECT r.project_id, v.status, count(*)::int AS n
        FROM projects_verifications v
        JOIN projects_runs r ON r.id = v.run_id
        WHERE v.tenant_id = ${tenantId}
          AND r.tenant_id = ${tenantId}
          AND r.project_id = ANY(${projectIds}::text[])
          AND r.status <> 'canceled'
        GROUP BY r.project_id, v.status`,
      prisma.$queryRaw<EvidenceRow[]>`
        SELECT i.project_id, c.status, count(*)::int AS n
        FROM projects_acceptance_criteria c
        JOIN projects_issues i ON i.id = c.issue_id
        JOIN projects_workflow_states s
          ON s.id = i.workflow_state_id AND s.tenant_id = i.tenant_id
        WHERE c.tenant_id = ${tenantId}
          AND i.tenant_id = ${tenantId}
          AND i.project_id = ANY(${projectIds}::text[])
          AND i.deleted_at IS NULL
          AND s.category <> 'canceled'
        GROUP BY i.project_id, c.status`,
      prisma.reconciliationObligation.groupBy({
        by: ['projectId', 'status'],
        where: { tenantId, projectId: { in: projectIds } },
        _count: { _all: true },
      }),
      prisma.docsPage.groupBy({
        by: ['projectId', 'unitStatus'],
        where: {
          tenantId,
          projectId: { in: projectIds },
          lifecycle: 'active',
          unitKind: { not: null },
        },
        _count: { _all: true },
      }),
    ])

  const category = new Map(states.map((state) => [state.id, state.category]))
  const byProject = new Map(
    projectIds.map((id) => [id, empty(id, generatedAt)] as const)
  )

  for (const row of issues) {
    const target = byProject.get(row.projectId ?? '')
    if (!target) continue
    const bucket = workBucket(category.get(row.workflowStateId))
    const n = row._count._all
    const estimate = row._sum.estimate ?? 0
    target.work[bucket] += n
    if (bucket === 'canceled') continue
    target.work.total += n
    target.work.estimate.total += estimate
    target.work.estimate.unestimated += n - row._count.estimate
    if (bucket === 'completed') target.work.estimate.completed += estimate
  }
  for (const row of runs) {
    const bucket = bucketOf(RUN_BUCKET_STATUSES, row.status)
    if (bucket) byProject.get(row.projectId)!.runs[bucket] += row._count._all
  }
  for (const row of checks) {
    const target = byProject.get(row.project_id)
    if (!target) continue
    const bucket = bucketOf(EVIDENCE_BUCKET_STATUSES, row.status)
    if (bucket) {
      target.verification.checks[bucket] += row.n
      target.verification[bucket] += row.n
    } else if (CHECK_SKIPPED.includes(row.status)) {
      target.verification.checks.skipped += row.n
    }
  }
  for (const row of criteria) {
    const target = byProject.get(row.project_id)
    if (!target) continue
    const bucket = bucketOf(EVIDENCE_BUCKET_STATUSES, row.status)
    if (bucket) {
      target.verification.criteria[bucket] += row.n
      target.verification[bucket] += row.n
    }
  }
  for (const row of obligations) {
    const bucket = bucketOf(OBLIGATION_BUCKET_STATUSES, row.status)
    if (bucket)
      byProject.get(row.projectId)!.documentation[bucket] += row._count._all
  }
  for (const row of pages) {
    const pending = row.unitStatus !== DOCS_CURRENT_STATUS
    byProject.get(row.projectId)!.documentation[
      pending ? 'pending' : 'current'
    ] += row._count._all
  }

  for (const progress of byProject.values()) {
    const { work } = progress
    if (work.total > 0) work.countRatio = work.completed / work.total
    if (work.estimate.total > 0)
      work.estimate.ratio = work.estimate.completed / work.estimate.total
  }
  return [...byProject.values()]
}

/**
 * Progress for many Projects in a bounded number of queries (seven per
 * 500-Project chunk), independent of how many Projects or records exist.
 * Ids that do not belong to the tenant are absent from the result.
 */
export async function getProjectProgressMany(
  tenantId: string,
  projectIds: readonly string[]
): Promise<Map<string, ProjectProgress>> {
  const unique = [...new Set(projectIds)]
  const owned = new Set<string>()
  const result = new Map<string, ProjectProgress>()
  const generatedAt = nowUnixSeconds()
  for (let start = 0; start < unique.length; start += PROGRESS_CHUNK) {
    const ids = unique.slice(start, start + PROGRESS_CHUNK)
    const projects = await prisma.project.findMany({
      where: { tenantId, id: { in: ids } },
      select: { id: true },
    })
    for (const project of projects) owned.add(project.id)
    const inTenant = ids.filter((id) => owned.has(id))
    if (inTenant.length === 0) continue
    for (const progress of await progressChunk(tenantId, inTenant, generatedAt))
      result.set(progress.projectId, progress)
  }
  return result
}

/**
 * Progress for one Project, or `null` when it is not in the tenant. Pass
 * `verifiedOwned: true` only when the caller already proved ownership, to skip
 * the existence query.
 */
export async function getProjectProgress(
  tenantId: string,
  projectId: string,
  options: { verifiedOwned?: boolean } = {}
): Promise<ProjectProgress | null> {
  if (options.verifiedOwned)
    return (
      (await progressChunk(tenantId, [projectId], nowUnixSeconds()))[0] ?? null
    )
  return (
    (await getProjectProgressMany(tenantId, [projectId])).get(projectId) ?? null
  )
}

const DEFAULT_DRILLDOWN_LIMIT = 100

const BUCKETS: Record<ProgressDimension, readonly string[]> = {
  work: ['completed', 'started', 'notStarted', 'canceled'],
  runs: ['active', 'completed', 'failed'],
  verification: ['verified', 'pending', 'failed'],
  documentation: ['current', 'pending'],
}

/** The records behind one progress bucket, newest first, bounded by `limit`. */
export async function getProjectProgressDrilldown(
  tenantId: string,
  projectId: string,
  dimension: ProgressDimension,
  bucket: string | undefined,
  limit = DEFAULT_DRILLDOWN_LIMIT
): Promise<
  | { data: ProjectProgressDrilldown; error: null }
  | { data: null; error: ProjectsError }
> {
  const project = await prisma.project.findFirst({
    where: { tenantId, id: projectId },
    select: { id: true },
  })
  if (!project)
    return { data: null, error: getError('projects/project-not-found') }
  if (bucket !== undefined && !BUCKETS[dimension].includes(bucket))
    return {
      data: null,
      error: getError('projects/invalid-request', {
        param: 'bucket',
        description: `Expected one of ${BUCKETS[dimension].join(', ')}.`,
      }),
    }

  const take = limit + 1
  let count = 0
  let items: ProgressDrilldownItem[] = []

  if (dimension === 'work') {
    const buckets = (
      bucket ? [bucket] : ['completed', 'started', 'notStarted']
    ) as WorkBucket[]
    const where: Prisma.IssueWhereInput = {
      tenantId,
      projectId,
      deletedAt: null,
      OR: buckets.map((entry) =>
        entry === 'notStarted'
          ? {
              workflowState: {
                is: {
                  category: {
                    notIn: Object.keys(WORK_BUCKET_BY_CATEGORY).filter(
                      (key) => workBucket(key) !== 'notStarted'
                    ),
                  },
                },
              },
            }
          : {
              workflowState: { is: { category: { in: categoriesFor(entry) } } },
            }
      ),
    }
    const [rows, total] = await Promise.all([
      prisma.issue.findMany({
        where,
        select: { id: true, identifier: true, title: true, status: true },
        orderBy: [{ updatedAt: 'desc' }, { id: 'asc' }],
        take,
      }),
      prisma.issue.count({ where }),
    ])
    count = total
    items = rows.map((row) => ({
      kind: 'issue',
      id: row.id,
      label: `${row.identifier} ${row.title}`,
      status: row.status,
      issueId: row.id,
      runId: null,
    }))
  } else if (dimension === 'runs') {
    const statuses = bucket
      ? RUN_BUCKET_STATUSES[bucket as keyof typeof RUN_BUCKET_STATUSES]
      : Object.values(RUN_BUCKET_STATUSES).flat()
    const where = { tenantId, projectId, status: { in: [...statuses] } }
    const [rows, total] = await Promise.all([
      prisma.run.findMany({
        where,
        select: {
          id: true,
          number: true,
          title: true,
          status: true,
          issueId: true,
        },
        orderBy: [{ updatedAt: 'desc' }, { id: 'asc' }],
        take,
      }),
      prisma.run.count({ where }),
    ])
    count = total
    items = rows.map((row) => ({
      kind: 'run',
      id: row.id,
      label: `Run ${row.number} ${row.title}`,
      status: row.status,
      issueId: row.issueId,
      runId: row.id,
    }))
  } else if (dimension === 'verification') {
    const statuses = bucket
      ? EVIDENCE_BUCKET_STATUSES[
          bucket as keyof typeof EVIDENCE_BUCKET_STATUSES
        ]
      : Object.values(EVIDENCE_BUCKET_STATUSES).flat()
    const checkWhere: Prisma.VerificationWhereInput = {
      tenantId,
      status: { in: [...statuses] },
      run: { is: { tenantId, projectId, status: { not: 'canceled' } } },
    }
    const criterionWhere: Prisma.IssueAcceptanceCriterionWhereInput = {
      tenantId,
      status: { in: [...statuses] },
      issue: {
        is: {
          tenantId,
          projectId,
          deletedAt: null,
          workflowState: { is: { category: { not: 'canceled' } } },
        },
      },
    }
    const [checks, checkTotal, criteria, criterionTotal] = await Promise.all([
      prisma.verification.findMany({
        where: checkWhere,
        select: {
          id: true,
          name: true,
          status: true,
          runId: true,
          run: { select: { issueId: true } },
        },
        orderBy: [{ updatedAt: 'desc' }, { id: 'asc' }],
        take,
      }),
      prisma.verification.count({ where: checkWhere }),
      prisma.issueAcceptanceCriterion.findMany({
        where: criterionWhere,
        select: { id: true, description: true, status: true, issueId: true },
        orderBy: [{ updatedAt: 'desc' }, { id: 'asc' }],
        take,
      }),
      prisma.issueAcceptanceCriterion.count({ where: criterionWhere }),
    ])
    count = checkTotal + criterionTotal
    items = [
      ...checks.map((row): ProgressDrilldownItem => ({
        kind: 'check',
        id: row.id,
        label: row.name,
        status: row.status,
        issueId: row.run.issueId,
        runId: row.runId,
      })),
      ...criteria.map((row): ProgressDrilldownItem => ({
        kind: 'acceptance-criterion',
        id: row.id,
        label: row.description.slice(0, 200),
        status: row.status,
        issueId: row.issueId,
        runId: null,
      })),
    ].slice(0, take)
  } else {
    const wantCurrent = bucket !== 'pending'
    const wantPending = bucket !== 'current'
    const obligationStatuses = [
      ...(wantCurrent ? OBLIGATION_BUCKET_STATUSES.current : []),
      ...(wantPending ? OBLIGATION_BUCKET_STATUSES.pending : []),
    ]
    const pageUnit: Prisma.DocsPageWhereInput[] = []
    if (wantPending)
      pageUnit.push(
        { unitStatus: null },
        { unitStatus: { not: DOCS_CURRENT_STATUS } }
      )
    if (wantCurrent) pageUnit.push({ unitStatus: DOCS_CURRENT_STATUS })
    const obligationWhere = {
      tenantId,
      projectId,
      status: { in: obligationStatuses },
    }
    const pageWhere: Prisma.DocsPageWhereInput = {
      tenantId,
      projectId,
      lifecycle: 'active',
      unitKind: { not: null },
      OR: pageUnit,
    }
    const [obligations, obligationTotal, pages, pageTotal] = await Promise.all([
      prisma.reconciliationObligation.findMany({
        where: obligationWhere,
        select: { id: true, sourceRef: true, status: true, runId: true },
        orderBy: [{ updatedAt: 'desc' }, { id: 'asc' }],
        take,
      }),
      prisma.reconciliationObligation.count({ where: obligationWhere }),
      prisma.docsPage.findMany({
        where: pageWhere,
        select: { id: true, title: true, unitStatus: true },
        orderBy: [{ updatedAt: 'desc' }, { id: 'asc' }],
        take,
      }),
      prisma.docsPage.count({ where: pageWhere }),
    ])
    count = obligationTotal + pageTotal
    items = [
      ...obligations.map((row): ProgressDrilldownItem => ({
        kind: 'reconciliation-obligation',
        id: row.id,
        label: row.sourceRef,
        status: row.status,
        issueId: null,
        runId: row.runId,
      })),
      ...pages.map((row): ProgressDrilldownItem => ({
        kind: 'docs-page',
        id: row.id,
        label: row.title,
        status: row.unitStatus ?? 'draft',
        issueId: null,
        runId: null,
      })),
    ].slice(0, take)
  }

  const hasMore = items.length > limit
  return {
    data: {
      object: 'projects.project-progress-drilldown',
      schemaVersion: PROJECT_PROGRESS_SCHEMA_VERSION,
      projectId,
      dimension,
      bucket: bucket ?? null,
      count,
      items: hasMore ? items.slice(0, limit) : items,
      hasMore,
    },
    error: null,
  }
}

const DAY = 86_400

/**
 * Work graph points, one per UTC day. Derived from Issue createdAt, completedAt
 * and canceledAt, so it shows how Work progressed, not past health or Updates.
 */
export async function getProjectProgressHistory(
  tenantId: string,
  projectId: string,
  days = 30
): Promise<
  | { data: ProjectProgressHistory; error: null }
  | { data: null; error: ProjectsError }
> {
  const project = await prisma.project.findFirst({
    where: { tenantId, id: projectId },
    select: { id: true },
  })
  if (!project)
    return { data: null, error: getError('projects/project-not-found') }

  const today = Math.floor(nowUnixSeconds() / DAY) * DAY
  const start = today - (days - 1) * DAY
  // Events before the window collapse into bucket -1 so one query yields both
  // the opening balance and each in-window day.
  const rows = await prisma.$queryRaw<
    { kind: string; bucket: bigint; n: number }[]
  >`
    SELECT kind, bucket, count(*)::int AS n FROM (
      SELECT 'created' AS kind,
        CASE WHEN created_at < ${start}::bigint THEN -1 ELSE (created_at / ${DAY}::bigint) * ${DAY}::bigint END AS bucket
        FROM projects_issues
        WHERE tenant_id = ${tenantId} AND project_id = ${projectId} AND deleted_at IS NULL
      UNION ALL
      SELECT 'completed',
        CASE WHEN completed_at < ${start}::bigint THEN -1 ELSE (completed_at / ${DAY}::bigint) * ${DAY}::bigint END
        FROM projects_issues
        WHERE tenant_id = ${tenantId} AND project_id = ${projectId} AND deleted_at IS NULL
          AND completed_at IS NOT NULL
      UNION ALL
      SELECT 'canceled',
        CASE WHEN canceled_at < ${start}::bigint THEN -1 ELSE (canceled_at / ${DAY}::bigint) * ${DAY}::bigint END
        FROM projects_issues
        WHERE tenant_id = ${tenantId} AND project_id = ${projectId} AND deleted_at IS NULL
          AND canceled_at IS NOT NULL
    ) events
    GROUP BY kind, bucket`

  const delta = new Map<
    number,
    { created: number; completed: number; canceled: number }
  >()
  for (const row of rows) {
    const key = Number(row.bucket)
    const entry = delta.get(key) ?? { created: 0, completed: 0, canceled: 0 }
    entry[row.kind as 'created' | 'completed' | 'canceled'] += row.n
    delta.set(key, entry)
  }
  let created = delta.get(-1)?.created ?? 0
  let completed = delta.get(-1)?.completed ?? 0
  let canceled = delta.get(-1)?.canceled ?? 0
  const points = []
  for (let date = start; date <= today; date += DAY) {
    const entry = delta.get(date)
    created += entry?.created ?? 0
    completed += entry?.completed ?? 0
    canceled += entry?.canceled ?? 0
    points.push({ date, scope: Math.max(created - canceled, 0), completed })
  }
  return {
    data: {
      object: 'projects.project-progress-history',
      schemaVersion: PROJECT_PROGRESS_SCHEMA_VERSION,
      projectId,
      basis: 'work-progress',
      points,
    },
    error: null,
  }
}
