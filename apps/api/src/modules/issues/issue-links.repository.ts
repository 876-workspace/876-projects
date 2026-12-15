import { prisma } from '../../db/index.js'
import {
  EVIDENCE_WHERE,
  type SatisfactionEvidence,
} from './issue-dependency-satisfaction.js'
import type {
  IssueDependencyRow,
  IssueRelationRow,
} from './issue-links.serializers.js'

type IssueLinkClient = Pick<typeof prisma, 'issueRelation' | 'issueDependency'>

/** Idempotent import of a directed or symmetric link. */
export async function upsertImportedRelation(params: CreateRelationParams) {
  return prisma.issueRelation.upsert({
    where: {
      tenantId_sourceIssueId_targetIssueId_type: {
        tenantId: params.tenantId,
        sourceIssueId: params.sourceIssueId,
        targetIssueId: params.targetIssueId,
        type: params.type,
      },
    },
    create: params,
    update: {},
  })
}

/** Idempotent import of a finish-to-start dependency. */
export async function upsertImportedDependency(params: {
  id: string
  tenantId: string
  predecessorIssueId: string
  successorIssueId: string
  createdBy: string | null
  createdAt: bigint
}) {
  return prisma.issueDependency.upsert({
    where: {
      tenantId_predecessorIssueId_successorIssueId: {
        tenantId: params.tenantId,
        predecessorIssueId: params.predecessorIssueId,
        successorIssueId: params.successorIssueId,
      },
    },
    create: { ...params, type: 'finish-to-start', lagMinutes: 0 },
    update: {},
  })
}

export type CreateRelationParams = {
  id: string
  tenantId: string
  sourceIssueId: string
  targetIssueId: string
  type: string
  directed: boolean
  createdBy: string | null
  createdAt: bigint
}

export type CreateDependencyParams = {
  id: string
  tenantId: string
  predecessorIssueId: string
  successorIssueId: string
  type: string
  lagMinutes: number
  satisfiedWhen: string
  createdBy: string | null
  createdAt: bigint
}

export type UpdateDependencyParams = {
  type?: string
  lagMinutes?: number
  satisfiedWhen?: string
}

export type PredecessorIssuePlan = {
  id: string
  identifier: string
  plannedStartDate: bigint | number | null
  plannedFinishDate: bigint | number | null
}

export type DependencyWithPredecessor = IssueDependencyRow & {
  predecessor: PredecessorIssuePlan
}

export type IssueStatusRow = {
  id: string
  status: string
}

export async function listRelations(
  tenantId: string,
  issueId: string
): Promise<IssueRelationRow[]> {
  const rows = await prisma.issueRelation.findMany({
    where: {
      tenantId,
      OR: [{ sourceIssueId: issueId }, { targetIssueId: issueId }],
    },
    orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
  })
  return rows as unknown as IssueRelationRow[]
}

export async function findRelation(
  tenantId: string,
  id: string
): Promise<IssueRelationRow | null> {
  const row = await prisma.issueRelation.findFirst({
    where: { tenantId, id },
  })
  return row as unknown as IssueRelationRow | null
}

export async function findDirectedRelationFrom(
  tenantId: string,
  sourceIssueId: string,
  type: string,
  client: IssueLinkClient = prisma
): Promise<IssueRelationRow | null> {
  const row = await client.issueRelation.findFirst({
    where: { tenantId, sourceIssueId, type, directed: true },
  })
  return row as unknown as IssueRelationRow | null
}

export async function findUnorderedRelation(
  tenantId: string,
  firstIssueId: string,
  secondIssueId: string,
  type: string,
  client: IssueLinkClient = prisma
): Promise<IssueRelationRow | null> {
  const row = await client.issueRelation.findFirst({
    where: {
      tenantId,
      type,
      OR: [
        { sourceIssueId: firstIssueId, targetIssueId: secondIssueId },
        { sourceIssueId: secondIssueId, targetIssueId: firstIssueId },
      ],
    },
  })
  return row as unknown as IssueRelationRow | null
}

export async function createRelation(
  params: CreateRelationParams,
  client: IssueLinkClient = prisma
): Promise<IssueRelationRow> {
  const row = await client.issueRelation.create({ data: params })
  return row as unknown as IssueRelationRow
}

export async function deleteRelation(
  id: string,
  client: IssueLinkClient = prisma
): Promise<void> {
  await client.issueRelation.delete({ where: { id } })
}

export async function listPredecessorLinks(
  tenantId: string,
  issueId: string
): Promise<IssueDependencyRow[]> {
  const rows = await prisma.issueDependency.findMany({
    where: { tenantId, successorIssueId: issueId },
    orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
  })
  return rows as unknown as IssueDependencyRow[]
}

export async function listSuccessorLinks(
  tenantId: string,
  issueId: string
): Promise<IssueDependencyRow[]> {
  const rows = await prisma.issueDependency.findMany({
    where: { tenantId, predecessorIssueId: issueId },
    orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
  })
  return rows as unknown as IssueDependencyRow[]
}

export async function listSuccessorDependencies(
  tenantId: string,
  successorIssueId: string
): Promise<DependencyWithPredecessor[]> {
  const rows = await prisma.issueDependency.findMany({
    where: { tenantId, successorIssueId },
    include: {
      predecessor: {
        select: {
          id: true,
          identifier: true,
          plannedStartDate: true,
          plannedFinishDate: true,
        },
      },
    },
    orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
  })
  return rows as unknown as DependencyWithPredecessor[]
}

export async function findDependency(
  tenantId: string,
  id: string
): Promise<IssueDependencyRow | null> {
  const row = await prisma.issueDependency.findFirst({
    where: { tenantId, id },
  })
  return row as unknown as IssueDependencyRow | null
}

export async function findDependencyBetween(
  tenantId: string,
  predecessorIssueId: string,
  successorIssueId: string
): Promise<IssueDependencyRow | null> {
  const row = await prisma.issueDependency.findFirst({
    where: { tenantId, predecessorIssueId, successorIssueId },
  })
  return row as unknown as IssueDependencyRow | null
}

export async function createDependency(
  params: CreateDependencyParams,
  client: IssueLinkClient = prisma
): Promise<IssueDependencyRow> {
  const row = await client.issueDependency.create({ data: params })
  return row as unknown as IssueDependencyRow
}

export async function updateDependency(
  id: string,
  params: UpdateDependencyParams,
  client: IssueLinkClient = prisma
): Promise<IssueDependencyRow> {
  const row = await client.issueDependency.update({
    where: { id },
    data: params,
  })
  return row as unknown as IssueDependencyRow
}

export async function deleteDependency(
  id: string,
  client: IssueLinkClient = prisma
): Promise<void> {
  await client.issueDependency.delete({ where: { id } })
}

export async function listSuccessorIds(
  tenantId: string,
  predecessorIssueIds: string[]
): Promise<string[]> {
  if (predecessorIssueIds.length === 0) return []
  const rows = await prisma.issueDependency.findMany({
    where: {
      tenantId,
      predecessorIssueId: { in: predecessorIssueIds },
    },
    select: { successorIssueId: true },
  })
  return rows.map((row) => row.successorIssueId)
}

export async function listRelationsForIssues(
  tenantId: string,
  issueIds: string[]
): Promise<IssueRelationRow[]> {
  if (issueIds.length === 0) return []
  const rows = await prisma.issueRelation.findMany({
    where: {
      tenantId,
      OR: [
        { sourceIssueId: { in: issueIds } },
        { targetIssueId: { in: issueIds } },
      ],
    },
    select: {
      id: true,
      tenantId: true,
      sourceIssueId: true,
      targetIssueId: true,
      type: true,
      directed: true,
      createdBy: true,
      createdAt: true,
    },
  })
  return rows as unknown as IssueRelationRow[]
}

export async function listDependenciesForIssues(
  tenantId: string,
  issueIds: string[]
): Promise<IssueDependencyRow[]> {
  if (issueIds.length === 0) return []
  const rows = await prisma.issueDependency.findMany({
    where: {
      tenantId,
      OR: [
        { predecessorIssueId: { in: issueIds } },
        { successorIssueId: { in: issueIds } },
      ],
    },
    select: {
      id: true,
      tenantId: true,
      predecessorIssueId: true,
      successorIssueId: true,
      type: true,
      lagMinutes: true,
      satisfiedWhen: true,
      createdBy: true,
      createdAt: true,
    },
  })
  return rows as unknown as IssueDependencyRow[]
}

export async function listIssueStatuses(
  tenantId: string,
  issueIds: string[]
): Promise<Map<string, string>> {
  if (issueIds.length === 0) return new Map()
  const rows: IssueStatusRow[] = await prisma.issue.findMany({
    where: { tenantId, id: { in: issueIds }, deletedAt: null },
    select: { id: true, status: true },
  })
  return new Map(rows.map((row) => [row.id, row.status]))
}

/**
 * Which of the given Issues carry each kind of satisfaction evidence. Reads
 * the same filters as the blocked filter, so the two cannot disagree.
 */
export async function listSatisfactionEvidence(
  tenantId: string,
  issueIds: string[]
): Promise<Map<string, SatisfactionEvidence>> {
  const evidence = new Map<string, SatisfactionEvidence>(
    issueIds.map((id) => [
      id,
      { merged: false, deployed: false, accepted: false },
    ])
  )
  if (issueIds.length === 0) return evidence
  const kinds = ['merged', 'deployed', 'accepted'] as const
  const found = await Promise.all(
    kinds.map((kind) =>
      prisma.issue.findMany({
        where: { tenantId, id: { in: issueIds }, ...EVIDENCE_WHERE[kind] },
        select: { id: true },
      })
    )
  )
  kinds.forEach((kind, index) => {
    for (const row of found[index]!) {
      const entry = evidence.get(row.id)
      if (entry) entry[kind] = true
    }
  })
  return evidence
}
