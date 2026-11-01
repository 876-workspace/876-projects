import { prisma } from '../../db/index.js'
import { fromDbUnixSeconds } from '../../platform/timestamps.js'
import { getError, type ProjectsError } from '../../http/errors.js'

export type DocReadinessState =
  'current' | 'needs-update' | 'missing' | 'under-review'

export type DocReadinessFriendlyLabel =
  'Current' | 'Needs update' | 'Missing' | 'Under review'

export type DocProvenance = {
  plan: { id: string; title: string } | null
  issue: { id: string; identifier: string; title: string } | null
  run: { id: string; number: number; title: string } | null
  report: { id: string; title: string; executionId: string } | null
  entity: { id: string; key: string; name: string } | null
}

export type ProjectDocReadinessRow = {
  id: string
  kind: 'docs-unit' | 'obligation'
  title: string
  pageKey: string | null
  unitKind: string | null
  rawStatus: string
  readiness: DocReadinessState
  friendlyReadiness: DocReadinessFriendlyLabel
  provenance: DocProvenance
  updatedAt: number
}

export type ProjectDocsReadinessData = {
  counts: {
    current: number
    needsUpdate: number
    missing: number
    underReview: number
    pendingTotal: number
  }
  /** True when counts exceed the rows shown. Counts never come from rows. */
  truncated: boolean
  rows: ProjectDocReadinessRow[]
  byReadiness: {
    current: ProjectDocReadinessRow[]
    needsUpdate: ProjectDocReadinessRow[]
    missing: ProjectDocReadinessRow[]
    underReview: ProjectDocReadinessRow[]
  }
}

/** Rows shown per source; counts are computed over the full scope. */
export const PROJECT_DOCS_ROW_LIMIT = 250

export function toFriendlyDocReadiness(
  state: DocReadinessState
): DocReadinessFriendlyLabel {
  switch (state) {
    case 'current':
      return 'Current'
    case 'needs-update':
      return 'Needs update'
    case 'missing':
      return 'Missing'
    case 'under-review':
      return 'Under review'
  }
}

function classifyUnitReadiness(unitStatus: string | null): DocReadinessState {
  if (unitStatus === 'verified') return 'current'
  if (unitStatus === 'draft') return 'under-review'
  if (unitStatus === 'stub' || unitStatus === null) return 'missing'
  return 'needs-update'
}

export async function getProjectDocsReadiness(
  tenantId: string,
  projectId: string
): Promise<{
  data: ProjectDocsReadinessData | null
  error: ProjectsError | null
}> {
  const project = await prisma.project.findFirst({
    where: { tenantId, id: projectId },
    select: { id: true },
  })
  if (!project) {
    return { data: null, error: getError('projects/project-not-found') }
  }

  const pageScope = {
    tenantId,
    projectId,
    lifecycle: 'active',
    unitKind: { not: null },
  }
  const obligationScope = {
    tenantId,
    projectId,
    status: { in: ['fulfilled', 'pending', 'rejected'] },
  }
  const [pageGroups, obligationGroups, obligations, pages] = await Promise.all([
    prisma.docsPage.groupBy({
      by: ['unitStatus'],
      where: pageScope,
      _count: { _all: true },
    }),
    prisma.reconciliationObligation.groupBy({
      by: ['status'],
      where: obligationScope,
      _count: { _all: true },
    }),
    prisma.reconciliationObligation.findMany({
      where: obligationScope,
      orderBy: [{ updatedAt: 'desc' }, { id: 'asc' }],
      take: PROJECT_DOCS_ROW_LIMIT,
    }),
    prisma.docsPage.findMany({
      where: pageScope,
      include: {
        entity: {
          select: { id: true, key: true, name: true },
        },
        links: {
          select: {
            targetType: true,
            targetId: true,
            relation: true,
          },
        },
        revisions: {
          where: { state: { not: 'discarded' } },
          orderBy: { createdAt: 'desc' },
          take: 2,
          select: {
            id: true,
            state: true,
            runId: true,
            executionId: true,
            publicationEvidence: true,
          },
        },
      },
      orderBy: [{ updatedAt: 'desc' }, { id: 'asc' }],
      take: PROJECT_DOCS_ROW_LIMIT,
    }),
  ])

  const runIds = new Set<string>()
  const issueIds = new Set<string>()
  const planIds = new Set<string>()

  for (const ob of obligations) {
    if (ob.runId) runIds.add(ob.runId)
  }

  for (const page of pages) {
    for (const link of page.links) {
      if (link.targetType === 'run') runIds.add(link.targetId)
      if (link.targetType === 'issue') issueIds.add(link.targetId)
      if (link.targetType === 'plan') planIds.add(link.targetId)
    }
    for (const rev of page.revisions) {
      if (rev.runId) runIds.add(rev.runId)
    }
  }

  const [runs, directIssues, directPlans] = await Promise.all([
    runIds.size > 0
      ? prisma.run.findMany({
          where: { tenantId, id: { in: [...runIds] } },
          select: {
            id: true,
            number: true,
            title: true,
            issueId: true,
            planId: true,
            issue: {
              select: {
                id: true,
                identifier: true,
                title: true,
                deletedAt: true,
              },
            },
            plan: { select: { id: true, title: true } },
            executions: {
              orderBy: { createdAt: 'desc' },
              take: 3,
              select: {
                id: true,
                reports: {
                  orderBy: { sequence: 'desc' },
                  take: 1,
                  select: { id: true, title: true },
                },
              },
            },
          },
        })
      : Promise.resolve([]),
    issueIds.size > 0
      ? prisma.issue.findMany({
          where: { tenantId, id: { in: [...issueIds] }, deletedAt: null },
          select: { id: true, identifier: true, title: true },
        })
      : Promise.resolve([]),
    planIds.size > 0
      ? prisma.plan.findMany({
          where: { tenantId, id: { in: [...planIds] } },
          select: { id: true, title: true },
        })
      : Promise.resolve([]),
  ])

  const runById = new Map(runs.map((r) => [r.id, r]))
  const issueById = new Map(directIssues.map((i) => [i.id, i]))
  const planById = new Map(directPlans.map((p) => [p.id, p]))

  for (const r of runs) {
    if (r.issue && r.issue.deletedAt === null)
      issueById.set(r.issue.id, r.issue)
    if (r.plan) planById.set(r.plan.id, r.plan)
  }

  const rows: ProjectDocReadinessRow[] = []

  for (const page of pages) {
    const readiness = classifyUnitReadiness(page.unitStatus)
    const runLink = page.links.find((l) => l.targetType === 'run')
    const issueLink = page.links.find((l) => l.targetType === 'issue')
    const planLink = page.links.find((l) => l.targetType === 'plan')
    const latestRevision = page.revisions[0] ?? null

    const resolvedRunId = runLink?.targetId ?? latestRevision?.runId ?? null
    const runRecord = resolvedRunId
      ? (runById.get(resolvedRunId) ?? null)
      : null

    const resolvedIssueId = issueLink?.targetId ?? runRecord?.issueId ?? null
    const issueRecord = resolvedIssueId
      ? (issueById.get(resolvedIssueId) ?? null)
      : null

    const resolvedPlanId = planLink?.targetId ?? runRecord?.planId ?? null
    const planRecord = resolvedPlanId
      ? (planById.get(resolvedPlanId) ?? null)
      : null

    let reportRecord: DocProvenance['report'] = null
    if (runRecord) {
      for (const exec of runRecord.executions) {
        const rep = exec.reports[0]
        if (rep) {
          reportRecord = {
            id: rep.id,
            title: rep.title,
            executionId: exec.id,
          }
          break
        }
      }
    }

    rows.push({
      id: page.id,
      kind: 'docs-unit',
      title: page.title,
      pageKey: page.key,
      unitKind: page.unitKind,
      rawStatus: page.unitStatus ?? 'stub',
      readiness,
      friendlyReadiness: toFriendlyDocReadiness(readiness),
      provenance: {
        plan: planRecord
          ? { id: planRecord.id, title: planRecord.title }
          : null,
        issue: issueRecord
          ? {
              id: issueRecord.id,
              identifier: issueRecord.identifier,
              title: issueRecord.title,
            }
          : null,
        run: runRecord
          ? {
              id: runRecord.id,
              number: runRecord.number,
              title: runRecord.title,
            }
          : null,
        report: reportRecord,
        entity: page.entity
          ? {
              id: page.entity.id,
              key: page.entity.key,
              name: page.entity.name,
            }
          : null,
      },
      updatedAt: fromDbUnixSeconds(page.updatedAt),
    })
  }

  for (const ob of obligations) {
    const readiness: DocReadinessState =
      ob.status === 'fulfilled' ? 'current' : 'needs-update'
    const runRecord = runById.get(ob.runId) ?? null
    const issueRecord = runRecord?.issue
      ? (issueById.get(runRecord.issue.id) ?? null)
      : null
    const planRecord = runRecord?.plan ?? null

    let reportRecord: DocProvenance['report'] = null
    if (runRecord) {
      for (const exec of runRecord.executions) {
        const rep = exec.reports[0]
        if (rep) {
          reportRecord = {
            id: rep.id,
            title: rep.title,
            executionId: exec.id,
          }
          break
        }
      }
    }

    rows.push({
      id: ob.id,
      kind: 'obligation',
      title: `Reconciliation: ${ob.sourceRef}`,
      pageKey: null,
      unitKind: 'obligation',
      rawStatus: ob.status,
      readiness,
      friendlyReadiness: toFriendlyDocReadiness(readiness),
      provenance: {
        plan: planRecord
          ? { id: planRecord.id, title: planRecord.title }
          : null,
        issue: issueRecord
          ? {
              id: issueRecord.id,
              identifier: issueRecord.identifier,
              title: issueRecord.title,
            }
          : null,
        run: runRecord
          ? {
              id: runRecord.id,
              number: runRecord.number,
              title: runRecord.title,
            }
          : null,
        report: reportRecord,
        entity: null,
      },
      updatedAt: fromDbUnixSeconds(ob.updatedAt),
    })
  }

  const current = rows.filter((r) => r.readiness === 'current')
  const needsUpdate = rows.filter((r) => r.readiness === 'needs-update')
  const missing = rows.filter((r) => r.readiness === 'missing')
  const underReview = rows.filter((r) => r.readiness === 'under-review')

  const totals = { current: 0, needsUpdate: 0, missing: 0, underReview: 0 }
  const bucketKey = {
    current: 'current',
    'needs-update': 'needsUpdate',
    missing: 'missing',
    'under-review': 'underReview',
  } as const
  for (const group of pageGroups)
    totals[bucketKey[classifyUnitReadiness(group.unitStatus)]] +=
      group._count._all
  for (const group of obligationGroups)
    totals[group.status === 'fulfilled' ? 'current' : 'needsUpdate'] +=
      group._count._all
  const scoped =
    totals.current + totals.needsUpdate + totals.missing + totals.underReview

  return {
    data: {
      counts: {
        ...totals,
        pendingTotal: totals.needsUpdate + totals.missing + totals.underReview,
      },
      truncated: rows.length < scoped,
      rows,
      byReadiness: {
        current,
        needsUpdate,
        missing,
        underReview,
      },
    },
    error: null,
  }
}

export async function getDocsPageProvenance(
  tenantId: string,
  projectId: string,
  pageId: string
): Promise<DocProvenance> {
  const page = await prisma.docsPage.findFirst({
    where: { id: pageId, tenantId, projectId },
    include: {
      entity: { select: { id: true, key: true, name: true } },
      links: { select: { targetType: true, targetId: true } },
      revisions: {
        where: { state: { not: 'discarded' } },
        orderBy: { createdAt: 'desc' },
        take: 1,
        select: { runId: true, executionId: true },
      },
    },
  })
  if (!page) {
    return {
      plan: null,
      issue: null,
      run: null,
      report: null,
      entity: null,
    }
  }

  const runId =
    page.links.find((l) => l.targetType === 'run')?.targetId ??
    page.revisions[0]?.runId ??
    null
  const issueIdLink =
    page.links.find((l) => l.targetType === 'issue')?.targetId ?? null
  const planIdLink =
    page.links.find((l) => l.targetType === 'plan')?.targetId ?? null

  const run = runId
    ? await prisma.run.findFirst({
        where: { tenantId, id: runId },
        select: {
          id: true,
          number: true,
          title: true,
          issueId: true,
          planId: true,
          executions: {
            orderBy: { createdAt: 'desc' },
            take: 2,
            select: {
              id: true,
              reports: {
                orderBy: { sequence: 'desc' },
                take: 1,
                select: { id: true, title: true },
              },
            },
          },
        },
      })
    : null

  const resolvedIssueId = issueIdLink ?? run?.issueId ?? null
  const resolvedPlanId = planIdLink ?? run?.planId ?? null

  const [issue, plan] = await Promise.all([
    resolvedIssueId
      ? prisma.issue.findFirst({
          where: { tenantId, id: resolvedIssueId, deletedAt: null },
          select: { id: true, identifier: true, title: true },
        })
      : Promise.resolve(null),
    resolvedPlanId
      ? prisma.plan.findFirst({
          where: { tenantId, id: resolvedPlanId },
          select: { id: true, title: true },
        })
      : Promise.resolve(null),
  ])

  let report: DocProvenance['report'] = null
  if (run) {
    for (const exec of run.executions) {
      const rep = exec.reports[0]
      if (rep) {
        report = { id: rep.id, title: rep.title, executionId: exec.id }
        break
      }
    }
  }

  return {
    plan: plan ? { id: plan.id, title: plan.title } : null,
    issue: issue
      ? { id: issue.id, identifier: issue.identifier, title: issue.title }
      : null,
    run: run ? { id: run.id, number: run.number, title: run.title } : null,
    report,
    entity: page.entity
      ? {
          id: page.entity.id,
          key: page.entity.key,
          name: page.entity.name,
        }
      : null,
  }
}
