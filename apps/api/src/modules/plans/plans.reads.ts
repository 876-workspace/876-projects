import type { DocumentLink } from '@876/projects/contracts'
import type { Plan, PlanRevision } from '../../db/generated/prisma/client.js'
import { prisma } from '../../db/index.js'
import { supersessionSessionId } from './plans.repository.js'

export type ResolvedPlan = {
  plan: Plan
}

export async function resolvePlanId(
  tenantId: string,
  projectId: string,
  planId: string
): Promise<ResolvedPlan | null> {
  const plan = await prisma.plan.findFirst({
    where: {
      tenantId,
      projectId,
      id: planId,
    },
  })
  if (!plan) return null
  return { plan }
}

/** Resolves a Plan by id alone, for callers that check Project scope themselves. */
export async function resolvePlanById(
  tenantId: string,
  planId: string
): Promise<Plan | null> {
  return prisma.plan.findFirst({ where: { tenantId, id: planId } })
}

/**
 * Ids of the Plans that a key or id names, in `projectIds` when given. Keys are
 * unique inside a Project only, so one key can name several Plans.
 */
export async function listPlanIdsByRef(
  tenantId: string,
  ref: string,
  projectIds?: readonly string[]
): Promise<string[]> {
  const plans = await prisma.plan.findMany({
    where: {
      tenantId,
      OR: [{ id: ref }, { key: ref }],
      ...(projectIds ? { projectId: { in: [...projectIds] } } : {}),
    },
    select: { id: true },
  })
  return plans.map((plan) => plan.id)
}

export async function listPlansByIssue(
  tenantId: string,
  projectId: string,
  issueId: string,
  kind?: string | null
): Promise<Plan[]> {
  return prisma.plan.findMany({
    where: {
      tenantId,
      projectId,
      links: {
        some: {
          tenantId,
          projectId,
          targetType: 'issue',
          targetId: issueId,
        },
      },
      ...(kind !== undefined ? planKindPredicateForRawKind(kind) : {}),
    },
    orderBy: [{ updatedAt: 'desc' }, { id: 'desc' }],
  })
}

function planKindPredicateForRawKind(kind: string | null) {
  // Plan.kind is required; a null kind filter matches nothing.
  if (kind === null) return { kind: { in: [] as string[] } }
  if (kind === 'plan')
    return {
      kind: { in: ['plan', 'exploration', 'project', 'goal-plan'] },
    }
  if (kind === 'implementation') return { kind: 'issue-plan' }
  if (kind === 'exploration' || kind === 'project' || kind === 'goal-plan')
    return { kind }
  // Only canonical folded/raw kinds and the canonical contract kinds may
  // filter; anything else matches nothing instead of an unchecked equality.
  return { kind: { in: [] as string[] } }
}

export async function latestRevision(plan: Plan): Promise<PlanRevision | null> {
  if (plan.currentRevisionId) {
    const revision = await prisma.planRevision.findFirst({
      where: { id: plan.currentRevisionId, planId: plan.id },
    })
    if (revision) return revision
  }
  return prisma.planRevision.findFirst({
    where: { planId: plan.id },
    orderBy: { number: 'desc' },
  })
}

export async function countRevisions(planId: string): Promise<number> {
  return prisma.planRevision.count({ where: { planId } })
}

export function planImportRevisionAt(tenantId: string, planId: string, at: number) {
  return prisma.planRevision.findFirst({
    where: { tenantId, planId, createdAt: { lte: BigInt(at) } },
    orderBy: { number: 'desc' },
    select: { title: true, bodyMarkdown: true },
  })
}

/**
 * Revision history, newest first. Numbers are the chronological plan
 * sequence (1, 2, 3, ...).
 */
export async function listRevisions(
  planId: string,
  options: { limit: number; startingAfter?: string }
): Promise<PlanRevision[]> {
  let items = await prisma.planRevision.findMany({
    where: { planId },
    orderBy: { number: 'desc' },
  })
  if (options.startingAfter) {
    const index = items.findIndex((item) => item.id === options.startingAfter)
    items = index === -1 ? [] : items.slice(index + 1)
  }
  return items.slice(0, options.limit + 1)
}

export async function retrieveRevisionById(
  planId: string,
  revisionId: string
): Promise<PlanRevision | null> {
  return prisma.planRevision.findFirst({
    where: { planId, id: revisionId },
  })
}

/**
 * Pinned plan revision body for change tours. Null when unresolved.
 * The revision belongs to a canonical Plan identity.
 */
export async function findPlanRevisionBody(
  tenantId: string,
  planId: string,
  revisionId: string
): Promise<{ id: string; planId: string; title: string; body: string } | null> {
  const revision = await prisma.planRevision.findFirst({
    where: { tenantId, planId, id: revisionId },
    select: { id: true, planId: true, title: true, bodyMarkdown: true },
  })
  if (!revision) return null
  return {
    id: revision.id,
    planId: revision.planId,
    title: revision.title,
    body: revision.bodyMarkdown,
  }
}

export function listPlanRevisionBodies(tenantId: string, ids: string[]) {
  if (ids.length === 0) return []
  return prisma.planRevision.findMany({
    where: { tenantId, id: { in: ids } },
    select: { id: true, bodyMarkdown: true },
  })
}

export async function readAssociations(plan: Plan): Promise<DocumentLink[]> {
  const rows = await prisma.planAssociation.findMany({
    where: {
      tenantId: plan.tenantId,
      projectId: plan.projectId,
      planId: plan.id,
      NOT: { targetType: 'plan' },
    },
    select: { targetType: true, targetId: true, relation: true },
    orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
  })
  const all: DocumentLink[] = rows.map((row) => ({
    targetType: row.targetType as DocumentLink['targetType'],
    targetId: row.targetId,
    relation: row.relation as DocumentLink['relation'],
  }))
  return [
    ...new Map(
      all.map((link) => [
        JSON.stringify([link.targetType, link.targetId, link.relation]),
        link,
      ])
    ).values(),
  ]
}

export type PrimaryIssueRun = { issueId: string | null; runId: string | null }

/**
 * Batch the owning issue/run per plan: the single `plans`-relation issue
 * link and the single `documents`-relation run link.
 */
export async function primaryIssueRunForPlans(
  tenantId: string,
  planIds: string[]
): Promise<Map<string, PrimaryIssueRun>> {
  const links = await prisma.planAssociation.findMany({
    where: {
      tenantId,
      planId: { in: planIds },
      OR: [
        { targetType: 'issue', relation: 'plans' },
        { targetType: 'run', relation: 'documents' },
      ],
    },
    select: { planId: true, targetType: true, targetId: true },
  })
  const byPlan = new Map<string, PrimaryIssueRun>()
  for (const id of planIds) byPlan.set(id, { issueId: null, runId: null })
  const issueCounts = new Map<string, string[]>()
  const runCounts = new Map<string, string[]>()
  for (const link of links) {
    const bucket =
      link.targetType === 'issue'
        ? issueCounts
        : link.targetType === 'run'
          ? runCounts
          : null
    if (!bucket) continue
    const list = bucket.get(link.planId) ?? []
    list.push(link.targetId)
    bucket.set(link.planId, list)
  }
  for (const [planId, list] of issueCounts) {
    if (list.length === 1) byPlan.get(planId)!.issueId = list[0]!
  }
  for (const [planId, list] of runCounts) {
    if (list.length === 1) byPlan.get(planId)!.runId = list[0]!
  }
  return byPlan
}

export type ListPlansForSummariesOptions = {
  limit: number
  startingAfter?: string
  issueId?: string
  runId?: string
}

/**
 * Summary listing over canonical Plans and their work associations.
 */
export async function listPlansForSummaries(
  tenantId: string,
  projectId: string,
  options: ListPlansForSummariesOptions
): Promise<Plan[]> {
  return prisma.plan.findMany({
    where: {
      tenantId,
      projectId,
      ...(options.issueId
        ? {
            links: {
              some: {
                tenantId,
                targetType: 'issue',
                targetId: options.issueId,
              },
            },
          }
        : {}),
      ...(options.runId
        ? {
            links: {
              some: {
                tenantId,
                targetType: 'run',
                targetId: options.runId,
              },
            },
          }
        : {}),
    },
    cursor: options.startingAfter ? { id: options.startingAfter } : undefined,
    skip: options.startingAfter ? 1 : 0,
    take: options.limit + 1,
    orderBy: [{ updatedAt: 'desc' }, { id: 'desc' }],
  })
}

export type ListPlansOptions = {
  limit: number
  startingAfter?: string
  status?: string
  kind?: string
  goalId?: string
  q?: string
  folder?: string
}

export async function listPlans(
  tenantId: string,
  projectId: string,
  options: ListPlansOptions
): Promise<Plan[]> {
  const { status, kind, goalId, q, folder } = options
  return prisma.plan.findMany({
    where: {
      tenantId,
      projectId,
      // An imported Plan's source reference names its folder.
      ...(folder ? { sourceRef: `plan:${folder}` } : {}),
      ...(goalId
        ? {
            links: {
              some: {
                tenantId,
                projectId,
                targetType: 'goal',
                targetId: goalId,
              },
            },
          }
        : {}),
      ...(q
        ? {
            AND: [
              {
                OR: [
                  { title: { contains: q, mode: 'insensitive' } },
                  { summary: { contains: q, mode: 'insensitive' } },
                  {
                    revisions: {
                      some: {
                        bodyMarkdown: { contains: q, mode: 'insensitive' },
                      },
                    },
                  },
                ],
              },
            ],
          }
        : {}),
      OR: [
        ...(!kind || kind !== 'implementation'
          ? [
              {
                ...(kind
                  ? {
                      kind,
                    }
                  : {
                      kind: {
                        in: ['exploration', 'project', 'goal-plan'],
                      },
                    }),
                ...(status ? { status } : {}),
              },
            ]
          : []),
        ...(!kind || kind === 'implementation'
          ? [
              {
                kind: 'issue-plan',
                ...(status === 'active'
                  ? { status: 'active' }
                  : status
                    ? { status }
                    : {}),
              },
            ]
          : []),
      ],
    },
    cursor: options.startingAfter ? { id: options.startingAfter } : undefined,
    skip: options.startingAfter ? 1 : 0,
    take: options.limit + 1,
    orderBy: [{ updatedAt: 'desc' }, { id: 'desc' }],
  })
}

/**
 * Plan context: runs pinned to the plan id.
 */
export async function planContext(
  tenantId: string,
  projectId: string,
  planId: string
) {
  const pinnedRuns = await prisma.run.findMany({
    where: { tenantId, projectId, planId: planId },
    select: { id: true, planRevisionId: true },
    take: 100,
    orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
  })
  return { pinnedRuns }
}

export type SupersedesSession = {
  id: string
  successorPlanId: string
  predecessorPlanIds: string[]
  targetType: string
  targetId: string
  reason: string | null
  provenance: unknown
  createdAt: bigint
}

type SupersedesRow = {
  id: string
  planId: string
  targetId: string
  metadata: unknown
  createdAt: bigint
}

function supersedesMetadata(row: SupersedesRow): {
  sessionId: string
  targetType: string
  targetId: string
  reason: string | null
  provenance: unknown
} | null {
  const metadata = row.metadata as {
    targetType?: unknown
    targetId?: unknown
    reason?: unknown
    provenance?: unknown
  } | null
  const sessionId = supersessionSessionId(row.metadata)
  if (
    !metadata ||
    !sessionId ||
    typeof metadata.targetType !== 'string' ||
    typeof metadata.targetId !== 'string'
  ) {
    return null
  }
  return {
    sessionId,
    targetType: metadata.targetType,
    targetId: metadata.targetId,
    reason: typeof metadata.reason === 'string' ? metadata.reason : null,
    provenance: metadata.provenance ?? null,
  }
}

/**
 * Plan lineage sessions touching a plan, newest first. One link per
 * predecessor regroups by session id to reproduce session rows (id +
 * predecessorIds array). Multi-predecessor order is deterministic but not
 * guaranteed to match the source array order; single-predecessor sessions
 * (the observed shape) reproduce exactly.
 */
export async function listSupersedesLinks(
  tenantId: string,
  projectId: string,
  planId: string
): Promise<SupersedesSession[]> {
  const rows = await prisma.planAssociation.findMany({
    where: {
      tenantId,
      projectId,
      relation: 'supersedes',
      targetType: 'plan',
      OR: [{ planId }, { targetId: planId }],
    },
    orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
    take: 500,
  })
  const sessions = new Map<string, SupersedesSession>()
  for (const row of [...rows].reverse()) {
    const metadata = supersedesMetadata(row)
    if (!metadata) continue
    const existing = sessions.get(metadata.sessionId)
    if (existing) {
      existing.predecessorPlanIds.push(row.targetId)
    } else {
      sessions.set(metadata.sessionId, {
        id: metadata.sessionId,
        successorPlanId: row.planId,
        predecessorPlanIds: [row.targetId],
        targetType: metadata.targetType,
        targetId: metadata.targetId,
        reason: metadata.reason,
        provenance: metadata.provenance,
        createdAt: row.createdAt,
      })
    }
  }
  return [...sessions.values()]
    .sort((a, b) =>
      a.createdAt === b.createdAt
        ? a.id < b.id
          ? 1
          : a.id > b.id
            ? -1
            : 0
        : a.createdAt < b.createdAt
          ? 1
          : -1
    )
    .slice(0, 101)
}

export async function documentStanding(
  tenantId: string,
  projectId: string,
  planIds: string[],
  issueId?: string
): Promise<
  Map<
    string,
    { planStanding: 'current' | 'previous' | null; linkRole: string | null }
  >
> {
  if (planIds.length === 0) return new Map()
  const targetType = issueId ? 'issue' : 'project'
  const targetId = issueId ?? projectId
  const [links, supersedes] = await Promise.all([
    prisma.planAssociation.findMany({
      where: {
        tenantId,
        projectId,
        targetType,
        targetId,
        planId: { in: planIds },
      },
      select: { planId: true, relation: true },
    }),
    prisma.planAssociation.findMany({
      where: {
        tenantId,
        projectId,
        relation: 'supersedes',
        targetType: 'plan',
        targetId: { in: planIds },
      },
      select: { targetId: true, metadata: true },
    }),
  ])
  const previous = new Set(
    supersedes
      .filter((row) => {
        const metadata = row.metadata as { targetId?: unknown } | null
        return metadata?.targetId === targetId
      })
      .map((row) => row.targetId)
  )
  return new Map(
    planIds.map((id) => {
      const role =
        links.find(
          (row) => row.planId === id && row.relation === 'primary_plan'
        )?.relation ??
        links.find(
          (row) =>
            row.planId === id &&
            [
              'supporting',
              'design',
              'research',
              'reference',
              'generated_reference',
            ].includes(row.relation)
        )?.relation ??
        links.find((row) => row.planId === id)?.relation ??
        null
      return [
        id,
        {
          planStanding: previous.has(id)
            ? ('previous' as const)
            : role === 'primary_plan'
              ? ('current' as const)
              : null,
          linkRole: role,
        },
      ]
    })
  )
}

/** Id and title for Plans by id, for callers that label linked work. */
export function listPlanTitles(
  tenantId: string,
  ids: string[],
  projectIds?: readonly string[]
) {
  return prisma.plan.findMany({
    where: {
      tenantId,
      id: { in: ids },
      ...(projectIds ? { projectId: { in: [...projectIds] } } : {}),
    },
    select: { id: true, title: true },
  })
}

export function findPlanTitle(tenantId: string, planId: string) {
  return prisma.plan.findFirst({
    where: { tenantId, id: planId },
    select: { id: true, title: true },
  })
}

/** Id, title and key for Plans in one Project, for activity labels. */
export function listProjectPlanLabels(
  tenantId: string,
  projectId: string,
  ids: string[]
) {
  return prisma.plan.findMany({
    where: { tenantId, projectId, id: { in: ids } },
    select: { id: true, title: true, key: true },
  })
}

/** Plans associated with one target (for example an Issue), with titles. */
export function listPlanAssociationsForTarget(
  tenantId: string,
  projectId: string,
  target: { targetType: string; targetId: string },
  take: number
) {
  return prisma.planAssociation.findMany({
    where: { tenantId, projectId, ...target },
    include: { plan: { select: { id: true, title: true } } },
    take,
  })
}

export function findPlanSummary(tenantId: string, planId: string) {
  return prisma.plan.findFirst({
    where: { tenantId, id: planId },
    select: { id: true, title: true, status: true },
  })
}

export async function findPlanProjectId(tenantId: string, planId: string) {
  const plan = await prisma.plan.findFirst({
    where: { tenantId, id: planId },
    select: { projectId: true },
  })
  return plan?.projectId ?? null
}

export function listPlanProjects(tenantId: string, ids: string[]) {
  if (ids.length === 0) return []
  return prisma.plan.findMany({
    where: { tenantId, id: { in: ids } },
    select: { id: true, projectId: true },
  })
}

export function findPlanByKey(
  tenantId: string,
  projectId: string,
  key: string
) {
  return prisma.plan.findFirst({
    where: { tenantId, projectId, key },
    select: { id: true },
  })
}

export function findPlanBySourceRef(
  tenantId: string,
  projectId: string,
  sourceRef: string
) {
  return prisma.plan.findFirst({ where: { tenantId, projectId, sourceRef } })
}

/** Resolves a Plan in a Project by id or key, returning summary metadata. */
export function findPlanByRefInProject(
  tenantId: string,
  projectId: string,
  planRef: string
) {
  return prisma.plan.findFirst({
    where: {
      tenantId,
      projectId,
      OR: [{ id: planRef }, { key: planRef }],
    },
    select: { id: true, key: true, title: true, status: true },
  })
}

/** Lists summary metadata for every Plan in a Project. */
export function listProjectPlanSummaries(tenantId: string, projectId: string) {
  return prisma.plan.findMany({
    where: { tenantId, projectId },
    select: { id: true, key: true, title: true, status: true },
  })
}

/** Lists all Plan associations in a Project. */
export function listProjectPlanAssociations(
  tenantId: string,
  projectId: string
) {
  return prisma.planAssociation.findMany({
    where: { tenantId, projectId },
    select: {
      planId: true,
      targetType: true,
      targetId: true,
      relation: true,
    },
  })
}

/** The Goals that any of the given Plans serves. */
export function listPlanGoalLinks(tenantId: string, planIds: string[]) {
  return prisma.planAssociation.findMany({
    where: { tenantId, planId: { in: planIds }, targetType: 'goal' },
    select: { targetId: true },
  })
}

/** Lists summary metadata for a Plan's phases, ordered by number then position. */
export function listPlanPhaseSummaries(tenantId: string, planId: string) {
  return prisma.planPhase.findMany({
    where: { tenantId, planId },
    orderBy: [{ number: 'asc' }, { position: 'asc' }],
    select: { id: true, number: true, title: true, status: true },
  })
}

/** Lists phase ids belonging to any of the given Plans. */
export function listPlanPhaseIdsForPlans(tenantId: string, planIds: string[]) {
  if (planIds.length === 0) return Promise.resolve([] as Array<{ id: string }>)
  return prisma.planPhase.findMany({
    where: { tenantId, planId: { in: planIds } },
    select: { id: true },
  })
}
