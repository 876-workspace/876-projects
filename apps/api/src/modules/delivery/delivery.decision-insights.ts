import { prisma } from '../../db/index.js'
import { findPageSummary } from '../docs/index.js'
import { findPlanSummary } from '../plans/index.js'
import { getError } from '../../http/errors.js'
import { resolveEnabledTenant, type ServiceResult } from './delivery.service.js'
import * as repository from './delivery.repository.js'
import { serializeDecision } from './delivery.serializers.js'
import { listDecisionDependents } from './delivery.decision-dependents.repository.js'
import { formatProjectDecisionNumber } from '@876/projects/decision-mentions'
import {
  decisionAlternativesSchema,
  type Decision,
  type DecisionImpact as DecisionImpactContract,
} from '@876/projects/contracts'

export type DecisionRevision = {
  object: 'projects.decision-revision'
  id: string
  decisionId: string
  revision: number
  title: string
  bodyMarkdown: string
  alternatives: { option: string; reason: string }[]
  consequencesMarkdown: string
  note: string | null
  createdByUserId: string | null
  createdByExecutionId: string | null
  createdAt: number
}

export type DecisionHistory = {
  revisions: DecisionRevision[]
  supersedes: Decision[]
  supersededBy: Decision | null
}

export type ImpactItem = {
  type:
    | 'plan'
    | 'phase'
    | 'brief'
    | 'issue'
    | 'goal'
    | 'doc'
    | 'software-entity'
    | 'code-path'
    | 'pull-request'
    | 'decision'
    | 'execution'
    | 'report'
    | 'release'
  id: string
  label: string
  status: string | null
  relation:
    'governs' | 'implements' | 'documents' | 'supports' | 'conflicts-with'
}

export type DecisionImpact = {
  decisionId: string
  docs: ImpactItem[]
  briefs: ImpactItem[]
  issues: ImpactItem[]
  goals: ImpactItem[]
  plans: ImpactItem[]
  phases: ImpactItem[]
  softwareEntities: ImpactItem[]
  dependents?: DecisionImpactContract['dependents']
  codePaths: ImpactItem[]
  pullRequests: ImpactItem[]
  releases: ImpactItem[]
  conflicts: ImpactItem[]
}

export type DecisionCheck = {
  code:
    | 'conflicting-accepted'
    | 'supersede-chain-broken'
    | 'superseded-without-successor'
    | 'dangling-reference'
    | 'duplicate-source'
  decisionId: string
  detail: string
}

export function serializeDecisionRevision(
  row: repository.DecisionRevisionRow
): DecisionRevision {
  return {
    object: 'projects.decision-revision',
    id: row.id,
    decisionId: row.decisionId,
    revision: row.revision,
    title: row.title,
    bodyMarkdown: row.bodyMarkdown,
    alternatives: decisionAlternativesSchema.catch([]).parse(row.alternatives),
    consequencesMarkdown: row.consequencesMarkdown,
    note: row.note ?? null,
    createdByUserId: row.createdByUserId ?? null,
    createdByExecutionId: row.createdByExecutionId ?? null,
    createdAt: Number(row.createdAt),
  }
}

export function getDecisionDisplayId(decision: {
  number?: number | null
  id: string
}): string {
  if (decision.number !== null && decision.number !== undefined) {
    return formatProjectDecisionNumber(decision.number)
  }
  return decision.id
}

export async function decisionHistory(
  organizationId: string,
  decisionId: string
): Promise<ServiceResult<DecisionHistory>> {
  const tenantResolution = await resolveEnabledTenant(organizationId)
  if (tenantResolution.error !== null) {
    return { data: null, error: tenantResolution.error }
  }
  const tenantId = tenantResolution.data.id

  const decision = await repository.retrieveDecision(tenantId, decisionId)
  if (!decision) {
    return {
      data: null,
      error: getError('projects/decision-not-found'),
    }
  }

  const revisions = await repository.listDecisionRevisions(tenantId, decisionId)

  const supersedesRows = await prisma.decision.findMany({
    where: { tenantId, supersededById: decisionId },
    include: { plan: { select: { key: true } } },
    orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
  })

  let supersededBy: Decision | null = null
  if (decision.supersededById) {
    const supersededByRow = await repository.retrieveDecision(
      tenantId,
      decision.supersededById
    )
    if (supersededByRow) {
      supersededBy = serializeDecision(supersededByRow) as Decision
    }
  }

  return {
    data: {
      revisions: revisions.map(serializeDecisionRevision),
      supersedes: supersedesRows.map((r) => serializeDecision(r) as Decision),
      supersededBy,
    },
    error: null,
  }
}

export async function decisionImpact(
  organizationId: string,
  decisionId: string
): Promise<ServiceResult<DecisionImpact>> {
  const tenantResolution = await resolveEnabledTenant(organizationId)
  if (tenantResolution.error !== null) {
    return { data: null, error: tenantResolution.error }
  }
  const tenantId = tenantResolution.data.id

  const decision = await repository.retrieveDecision(tenantId, decisionId)
  if (!decision) {
    return {
      data: null,
      error: getError('projects/decision-not-found'),
    }
  }

  const references = await repository.listDecisionReferences(
    tenantId,
    decisionId
  )
  const referencedByConflicts = await repository.listReferencesToTarget(
    tenantId,
    'decision',
    decisionId,
    'conflicts-with'
  )

  const docs: ImpactItem[] = []
  const briefs: ImpactItem[] = []
  const issues: ImpactItem[] = []
  const goals: ImpactItem[] = []
  const plans: ImpactItem[] = []
  const phases: ImpactItem[] = []
  const softwareEntities: ImpactItem[] = []
  const codePaths: ImpactItem[] = []
  const pullRequests: ImpactItem[] = []
  const releases: ImpactItem[] = []
  const conflicts: ImpactItem[] = []

  const TERMINAL_BRIEF_STATUSES = new Set(['completed', 'failed'])

  for (const ref of references) {
    if (ref.targetType === 'doc') {
      const doc = await findPageSummary(tenantId, ref.targetId)
      if (!doc) continue
      docs.push({
        type: 'doc',
        id: doc.id,
        label: doc.title,
        status:
          (doc as { status?: string; lifecycle?: string }).status ??
          doc.lifecycle ??
          null,
        relation: ref.relation as ImpactItem['relation'],
      })
    } else if (ref.targetType === 'brief') {
      const brief = await prisma.brief.findFirst({
        where: { id: ref.targetId, tenantId },
        select: { id: true, title: true, status: true },
      })
      if (!brief) continue
      if (TERMINAL_BRIEF_STATUSES.has(brief.status)) continue
      briefs.push({
        type: 'brief',
        id: brief.id,
        label: brief.title,
        status: brief.status ?? null,
        relation: ref.relation as ImpactItem['relation'],
      })
    } else if (ref.targetType === 'issue') {
      const issue = await prisma.issue.findFirst({
        where: { id: ref.targetId, tenantId },
        select: { id: true, identifier: true, title: true, status: true },
      })
      if (!issue) continue
      const label = issue.title
        ? `${issue.identifier} ${issue.title}`
        : issue.identifier
      issues.push({
        type: 'issue',
        id: issue.id,
        label,
        status: issue.status ?? null,
        relation: ref.relation as ImpactItem['relation'],
      })
    } else if (ref.targetType === 'goal') {
      const goal = await prisma.goal.findFirst({
        where: { id: ref.targetId, tenantId },
        select: { id: true, name: true, status: true },
      })
      if (!goal) continue
      goals.push({
        type: 'goal',
        id: goal.id,
        label: goal.name,
        status: goal.status ?? null,
        relation: ref.relation as ImpactItem['relation'],
      })
    } else if (ref.targetType === 'plan') {
      const plan = await findPlanSummary(tenantId, ref.targetId)
      if (!plan) continue
      plans.push({
        type: 'plan',
        id: plan.id,
        label: plan.title,
        status: plan.status ?? null,
        relation: ref.relation as ImpactItem['relation'],
      })
    } else if (ref.targetType === 'phase') {
      const phase = await prisma.planPhase.findFirst({
        where: { id: ref.targetId, tenantId },
        select: { id: true, title: true, status: true },
      })
      if (!phase) continue
      phases.push({
        type: 'phase',
        id: phase.id,
        label: phase.title,
        status: phase.status ?? null,
        relation: ref.relation as ImpactItem['relation'],
      })
    } else if (ref.targetType === 'software-entity') {
      const entity = await prisma.softwareEntity.findFirst({
        where: { id: ref.targetId, tenantId },
        select: { id: true, name: true, lifecycle: true },
      })
      if (!entity) continue
      softwareEntities.push({
        type: 'software-entity',
        id: entity.id,
        label: entity.name,
        status:
          (entity as { status?: string; lifecycle?: string }).status ??
          entity.lifecycle ??
          null,
        relation: ref.relation as ImpactItem['relation'],
      })
    } else if (ref.targetType === 'code-path') {
      const colonIndex = ref.targetId.indexOf(':')
      if (colonIndex <= 0) continue
      const repoId = ref.targetId.slice(0, colonIndex)
      const pathPart = ref.targetId.slice(colonIndex + 1)
      if (!pathPart.trim()) continue
      const repo = await prisma.repository.findFirst({
        where: { id: repoId, tenantId },
        select: { id: true },
      })
      if (!repo) continue
      codePaths.push({
        type: 'code-path',
        id: ref.targetId,
        label: pathPart,
        status: null,
        relation: ref.relation as ImpactItem['relation'],
      })
    } else if (ref.targetType === 'release') {
      const release = await prisma.release.findFirst({
        where: { id: ref.targetId, tenantId },
        select: { id: true, name: true, status: true },
      })
      if (!release) continue
      releases.push({
        type: 'release',
        id: release.id,
        label: release.name,
        status: release.status,
        relation: ref.relation as ImpactItem['relation'],
      })
    } else if (ref.targetType === 'pull-request') {
      const pr = await prisma.codePullRequest.findFirst({
        where: { id: ref.targetId, tenantId },
        select: { id: true, title: true, state: true },
      })
      if (!pr) continue
      pullRequests.push({
        type: 'pull-request',
        id: pr.id,
        label: pr.title ?? '',
        status: pr.state ?? null,
        relation: ref.relation as ImpactItem['relation'],
      })
    }
  }

  const conflictingDecisionIds = new Set<string>()
  for (const ref of references) {
    if (
      ref.targetType === 'decision' &&
      ref.relation === 'conflicts-with' &&
      ref.targetId !== decisionId
    ) {
      conflictingDecisionIds.add(ref.targetId)
    }
  }
  for (const ref of referencedByConflicts) {
    if (ref.decisionId !== decisionId) {
      conflictingDecisionIds.add(ref.decisionId)
    }
  }

  for (const otherId of conflictingDecisionIds) {
    const other = await repository.retrieveDecision(tenantId, otherId)
    if (other && other.status === 'accepted') {
      conflicts.push({
        type: 'decision',
        id: other.id,
        label: other.title,
        status: other.status,
        relation: 'conflicts-with',
      })
    }
  }

  return {
    data: {
      decisionId,
      docs,
      briefs,
      issues,
      goals,
      plans,
      phases,
      softwareEntities,
      dependents: decision.projectId
        ? await listDecisionDependents(tenantId, decision.projectId, decisionId, references)
        : [],
      codePaths,
      pullRequests,
      releases,
      conflicts,
    },
    error: null,
  }
}

export async function decisionChecks(
  organizationId: string,
  projectId: string
): Promise<ServiceResult<DecisionCheck[]>> {
  const tenantResolution = await resolveEnabledTenant(organizationId)
  if (tenantResolution.error !== null) {
    return { data: null, error: tenantResolution.error }
  }
  const tenantId = tenantResolution.data.id

  const projectDecisions = await repository.listProjectDecisionsWithReferences(
    tenantId,
    projectId
  )

  const decisionMap = new Map<string, (typeof projectDecisions)[number]>()
  for (const d of projectDecisions) {
    decisionMap.set(d.id, d)
  }

  const findings: DecisionCheck[] = []

  // 1. conflicting-accepted: an accepted Decision with a conflicts-with reference to another accepted Decision;
  // report once per pair, with the smaller id as decisionId. Detail: Conflicts with {displayId of the other}.
  const reportedConflictPairs = new Set<string>()
  for (const d of projectDecisions) {
    if (d.status !== 'accepted') continue
    for (const ref of d.references) {
      if (ref.targetType === 'decision' && ref.relation === 'conflicts-with') {
        const otherId = ref.targetId
        if (otherId === d.id) continue
        let other = decisionMap.get(otherId)
        if (!other) {
          const dbOther = await repository.retrieveDecision(tenantId, otherId)
          if (dbOther) other = dbOther as (typeof projectDecisions)[number]
        }
        if (other && other.status === 'accepted') {
          const [smallerId, largerId] =
            d.id < otherId ? [d.id, otherId] : [otherId, d.id]
          const pairKey = `${smallerId}:${largerId}`
          if (!reportedConflictPairs.has(pairKey)) {
            reportedConflictPairs.add(pairKey)
            const largerDec = largerId === d.id ? d : other
            findings.push({
              code: 'conflicting-accepted',
              decisionId: smallerId,
              detail: `Conflicts with ${getDecisionDisplayId(largerDec)}.`,
            })
          }
        }
      }
    }
  }

  // 2. supersede-chain-broken: supersededById equals its own id, or points to a rejected Decision.
  // Detail: Superseded by {displayId}, which is rejected. or Supersedes itself.
  for (const d of projectDecisions) {
    if (d.supersededById === d.id) {
      findings.push({
        code: 'supersede-chain-broken',
        decisionId: d.id,
        detail: 'Supersedes itself.',
      })
    } else if (d.supersededById) {
      let target = decisionMap.get(d.supersededById)
      if (!target) {
        const dbTarget = await repository.retrieveDecision(
          tenantId,
          d.supersededById
        )
        if (dbTarget) target = dbTarget as (typeof projectDecisions)[number]
      }
      if (target && target.status === 'rejected') {
        findings.push({
          code: 'supersede-chain-broken',
          decisionId: d.id,
          detail: `Superseded by ${getDecisionDisplayId(target)}, which is rejected.`,
        })
      }
    }
  }

  // 3. superseded-without-successor: status superseded and supersededById null.
  // Detail: Superseded, but no successor is recorded.
  for (const d of projectDecisions) {
    if (d.status === 'superseded' && !d.supersededById) {
      findings.push({
        code: 'superseded-without-successor',
        decisionId: d.id,
        detail: 'Superseded, but no successor is recorded.',
      })
    }
  }

  // 4. dangling-reference: a reference whose target no longer exists.
  // Detail: Links to a missing {targetType} {targetId}.
  for (const d of projectDecisions) {
    for (const ref of d.references) {
      const exists = await repository.targetExists(
        tenantId,
        ref.targetType,
        ref.targetId
      )
      if (!exists) {
        findings.push({
          code: 'dangling-reference',
          decisionId: d.id,
          detail: `Links to a missing ${ref.targetType} ${ref.targetId}.`,
        })
      }
    }
  }

  // 5. duplicate-source: two or more Decisions with the same non-null sourceRef; report each.
  // Detail: Same source as {other displayIds}.
  const sourceRefMap = new Map<string, (typeof projectDecisions)[number][]>()
  for (const d of projectDecisions) {
    if (d.sourceRef && d.sourceRef.trim()) {
      const key = d.sourceRef.trim()
      const group = sourceRefMap.get(key) ?? []
      group.push(d)
      sourceRefMap.set(key, group)
    }
  }

  for (const group of sourceRefMap.values()) {
    if (group.length >= 2) {
      for (const d of group) {
        const others = group.filter((item) => item.id !== d.id)
        const otherDisplayIds = others
          .map(getDecisionDisplayId)
          .sort()
          .join(', ')
        findings.push({
          code: 'duplicate-source',
          decisionId: d.id,
          detail: `Same source as ${otherDisplayIds}.`,
        })
      }
    }
  }

  return {
    data: findings,
    error: null,
  }
}
