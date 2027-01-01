import { getLogger } from '../../platform/logger.js'
import { getError } from '../../http/errors.js'
import { markSectionsPossiblyStale } from '../docs/index.js'
import { findPlanByKey, resolvePlanById, retrievePlan } from '../plans/index.js'
import { matchesGuidancePath } from '@876/projects/guidance'
import { parseDecisionMentions } from '@876/projects/decision-mentions'
import type {
  AppliedDecision,
  Decision,
  DecisionReference,
  DecisionReferenceInput,
  DecisionReferenceRemove,
  DecisionReferences,
} from '@876/projects/contracts'
import { resolveEnabledTenant, type ServiceResult } from './delivery.service.js'
import * as repository from './delivery.repository.js'
import { serializeDecision, type DecisionRow } from './delivery.serializers.js'

const log = getLogger('delivery-decision-references')

export type DecisionPhase = { id: string; number: number; title: string }

/**
 * The phases each Decision applies to: its own `phaseId` and the phases that
 * reference it, each once, by number. A Plan's Decision lists only that Plan's.
 */
async function listDecisionPhases(
  tenantId: string,
  decisions: readonly {
    id: string
    projectId?: string | null
    planId?: string | null
    phaseId?: string | null
  }[]
): Promise<Map<string, DecisionPhase[]>> {
  const references = await repository.listPhaseReferences(
    tenantId,
    decisions.map((decision) => decision.id)
  )
  const heads = new Map(
    (
      await repository.listPhaseHeads(tenantId, [
        ...new Set([
          ...references.map((reference) => reference.targetId),
          ...decisions.flatMap((decision) => decision.phaseId ?? []),
        ]),
      ])
    ).map((head) => [head.id, head])
  )
  return new Map(
    decisions.map((decision) => {
      const ids = new Set([
        ...(decision.phaseId ? [decision.phaseId] : []),
        ...references
          .filter((reference) => reference.decisionId === decision.id)
          .map((reference) => reference.targetId),
      ])
      const phases = [...ids]
        .flatMap((id) => heads.get(id) ?? [])
        .filter(
          (head) =>
            head.projectId === decision.projectId &&
            (!decision.planId || head.planId === decision.planId)
        )
        .sort((a, b) => a.number - b.number)
        .map(({ id, number, title }) => ({ id, number, title }))
      return [decision.id, phases]
    })
  )
}

export async function withDecisionPhases<
  T extends {
    id: string
    projectId?: string | null
    planId?: string | null
    phaseId?: string | null
  },
>(
  tenantId: string,
  decisions: readonly T[]
): Promise<(T & { phases: DecisionPhase[] })[]> {
  const phases = await listDecisionPhases(tenantId, decisions)
  return decisions.map((decision) => ({
    ...decision,
    phases: phases.get(decision.id) ?? [],
  }))
}

/**
 * Makes the imported phase references of a folder's Decisions match its files,
 * and returns the phase numbers that changed, by file. References made by hand
 * stay, and a dry run writes nothing.
 */
export async function syncImportedPhaseReferences(
  tenantId: string,
  input: {
    /** `decisionId` and a phase `id` are null for records a dry run would create. */
    decisions: readonly {
      path: string
      decisionId: string | null
      /** The phase the Decision was made in; it needs no reference to it. */
      ownPhaseId: string | null
      phases: readonly { number: number; id: string | null }[]
    }[]
    planPhases: readonly { id: string; number: number }[]
    createdByUserId: string | null
    dryRun: boolean
  }
): Promise<Map<string, { added: number[]; removed: number[] }>> {
  const existing = await repository.listPhaseReferences(
    tenantId,
    input.decisions.flatMap((decision) => decision.decisionId ?? [])
  )
  const numbers = new Map(
    input.planPhases.map((phase) => [phase.id, phase.number])
  )
  const add: Parameters<
    typeof repository.writeImportedPhaseReferences
  >[1][number][] = []
  const removeIds: string[] = []
  const changes = new Map<string, { added: number[]; removed: number[] }>()
  for (const decision of input.decisions) {
    const governs = existing.filter(
      (reference) =>
        reference.decisionId === decision.decisionId &&
        reference.relation === 'governs'
    )
    const referenced = new Set(governs.map((reference) => reference.targetId))
    const wanted = new Set(decision.phases.map((phase) => phase.id))
    const added = decision.phases.filter(
      (phase) =>
        phase.id === null ||
        (phase.id !== decision.ownPhaseId && !referenced.has(phase.id))
    )
    const removed = governs.filter(
      (reference) =>
        reference.provenance === 'imported' && !wanted.has(reference.targetId)
    )
    for (const phase of added)
      if (phase.id && decision.decisionId)
        add.push({
          decisionId: decision.decisionId,
          phaseId: phase.id,
          createdByUserId: input.createdByUserId,
        })
    removeIds.push(...removed.map((reference) => reference.id))
    if (added.length || removed.length)
      changes.set(decision.path, {
        added: added.map((phase) => phase.number),
        removed: removed
          .flatMap((reference) => numbers.get(reference.targetId) ?? [])
          .sort((a, b) => a - b),
      })
  }
  if (!input.dryRun && (add.length || removeIds.length))
    await repository.writeImportedPhaseReferences(tenantId, add, removeIds)
  return changes
}

export function serializeDecisionReference(
  row: repository.DecisionReferenceRow
): DecisionReference {
  return {
    object: 'projects.decision-reference',
    id: row.id,
    decisionId: row.decisionId,
    targetType: row.targetType as DecisionReference['targetType'],
    targetId: row.targetId,
    targetBlockId: row.targetBlockId,
    relation: row.relation as DecisionReference['relation'],
    pinnedRevision: row.pinnedRevision,
    provenance: row.provenance as DecisionReference['provenance'],
    createdAt: Number(row.createdAt),
  }
}

export async function updateDecisionReferences(
  organizationId: string,
  decisionId: string,
  body: {
    add?: DecisionReferenceInput[]
    remove?: DecisionReferenceRemove[]
  },
  actor: {
    userId: string | null
    executionId: string | null
  }
): Promise<ServiceResult<DecisionReferences>> {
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

  const toAdd = body.add ?? []
  const toRemove = body.remove ?? []

  for (const item of toAdd) {
    if (
      (item.relation === 'conflicts-with' && item.targetType !== 'decision') ||
      (item.targetType === 'plan-document' && item.relation !== 'supports')
    ) {
      return {
        data: null,
        error: getError('projects/decision-reference-invalid', {
          params: { targetType: item.targetType, targetId: item.targetId },
          details: { targetType: item.targetType, targetId: item.targetId },
        }),
      }
    }
    if (item.targetType === 'decision') {
      const targetDecision = await repository.retrieveDecision(
        tenantId,
        item.targetId
      )
      if (!targetDecision || targetDecision.projectId !== decision.projectId) {
        return {
          data: null,
          error: getError('projects/decision-reference-invalid', {
            params: { targetType: item.targetType, targetId: item.targetId },
            details: { targetType: item.targetType, targetId: item.targetId },
          }),
        }
      }
    } else if (item.targetType === 'phase') {
      const [phase] = await repository.listPhaseHeads(tenantId, [item.targetId])
      // A phase of another Project would list this Decision there.
      if (!phase || phase.projectId !== decision.projectId) {
        return {
          data: null,
          error: getError('projects/decision-reference-invalid', {
            params: { targetType: item.targetType, targetId: item.targetId },
            details: { targetType: item.targetType, targetId: item.targetId },
          }),
        }
      }
    } else {
      const exists = await repository.targetExists(
        tenantId,
        item.targetType,
        item.targetId,
        ...(item.targetType === 'doc' ||
        item.targetType === 'software-setting' ||
        item.targetType === 'software-setting-default'
          ? ([decision.projectId ?? null] as const)
          : ([] as const))
      )
      if (!exists) {
        return {
          data: null,
          error: getError('projects/decision-reference-invalid', {
            params: { targetType: item.targetType, targetId: item.targetId },
            details: { targetType: item.targetType, targetId: item.targetId },
          }),
        }
      }
    }
  }

  for (const item of toAdd) {
    await repository.upsertDecisionReference({
      tenantId,
      decisionId,
      targetType: item.targetType,
      targetId: item.targetId,
      targetBlockId: item.targetBlockId ?? '',
      relation: item.relation,
      pinnedRevision: item.pinRevision ? decision.currentRevision : null,
      provenance: 'native',
      createdByUserId: actor.userId,
      createdByExecutionId: actor.executionId,
    })
  }

  for (const item of toRemove) {
    await repository.deleteDecisionReferences(
      tenantId,
      decisionId,
      item.targetType,
      item.targetId,
      item.relation
    )
  }

  return listForDecision(organizationId, decisionId)
}

export async function listForDecision(
  organizationId: string,
  decisionId: string,
  access = { canReadPlans: true }
): Promise<ServiceResult<DecisionReferences>> {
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
  const referencedBy = await repository.listReferencesToTarget(
    tenantId,
    'decision',
    decisionId
  )
  const phases = await phaseTargets(tenantId, [...references, ...referencedBy])
  const resolveReference = (row: repository.DecisionReferenceRow) =>
    resolveReferenceTarget(organizationId, tenantId, row, access, phases)

  return {
    data: {
      references: await Promise.all(references.map(resolveReference)),
      referencedBy: await Promise.all(referencedBy.map(resolveReference)),
    },
    error: null,
  }
}

async function phaseTargets(
  tenantId: string,
  rows: readonly repository.DecisionReferenceRow[]
) {
  const ids = rows
    .filter((row) => row.targetType === 'phase')
    .map((row) => row.targetId)
  if (ids.length === 0) return new Map()
  const heads = await repository.listPhaseHeads(tenantId, ids)
  return new Map(heads.map((head) => [head.id, head]))
}

async function resolveReferenceTarget(
  organizationId: string,
  tenantId: string,
  row: repository.DecisionReferenceRow,
  access: { canReadPlans: boolean },
  phases: Awaited<ReturnType<typeof phaseTargets>>
) {
  const reference = serializeDecisionReference(row)
  const phase =
    row.targetType === 'phase' && access.canReadPlans
      ? phases.get(row.targetId)
      : undefined
  if (phase)
    return {
      ...reference,
      label: `Phase ${phase.number} · ${phase.title}`,
      planId: phase.planId,
    }
  if (row.targetType !== 'plan-document') return reference
  const document = await repository.findPlanDocumentReference(
    tenantId,
    row.targetId
  )
  if (!document) return reference
  if (access.canReadPlans) {
    const plan = await resolvePlanById(tenantId, document.planId)
    if (plan) {
      const readable = await retrievePlan(
        organizationId,
        plan.projectId,
        plan.id
      )
      if (!readable.error)
        return {
          ...reference,
          label: `${document.title} (${document.path})`,
          planId: document.planId,
        }
    }
  }
  return { ...reference, label: 'A document of a plan you cannot open' }
}

/**
 * The paths some code-path reference of the repository covers, found with one
 * read, so callers skip `listForTarget` for every other path.
 */
export async function listPathsWithCodeReferences(
  organizationId: string,
  repositoryId: string,
  paths: readonly string[]
): Promise<string[]> {
  const tenantResolution = await resolveEnabledTenant(organizationId)
  if (tenantResolution.error !== null) return []
  const globs = (
    await repository.listCodePathReferences(
      tenantResolution.data.id,
      repositoryId
    )
  ).map(({ targetId }) => targetId.slice(targetId.indexOf(':') + 1))
  if (globs.length === 0) return []
  return paths.filter((path) => matchesGuidancePath(globs, [path]))
}

export async function listForTarget(
  organizationId: string,
  query: {
    targetType: DecisionReference['targetType']
    targetId: string
    relation?: DecisionReference['relation']
  },
  access = { canReadPlans: true }
): Promise<ServiceResult<AppliedDecision[]>> {
  const tenantResolution = await resolveEnabledTenant(organizationId)
  if (tenantResolution.error !== null) {
    return { data: null, error: tenantResolution.error }
  }
  const tenantId = tenantResolution.data.id

  let matchingRefs: repository.DecisionReferenceRow[]
  if (query.targetType === 'code-path') {
    const colonIndex = query.targetId.indexOf(':')
    const repositoryId =
      colonIndex >= 0 ? query.targetId.slice(0, colonIndex) : query.targetId
    const filePath = colonIndex >= 0 ? query.targetId.slice(colonIndex + 1) : ''
    const allRefs = await repository.listCodePathReferences(
      tenantId,
      repositoryId
    )
    const filteredByRelation = query.relation
      ? allRefs.filter((r) => r.relation === query.relation)
      : allRefs
    matchingRefs = filteredByRelation.filter((ref) => {
      const refColon = ref.targetId.indexOf(':')
      const glob =
        refColon >= 0 ? ref.targetId.slice(refColon + 1) : ref.targetId
      return matchesGuidancePath([glob], [filePath])
    })
  } else {
    matchingRefs = await repository.listReferencesToTarget(
      tenantId,
      query.targetType,
      query.targetId,
      query.relation
    )
  }

  const out: AppliedDecision[] = []
  const phases = await phaseTargets(tenantId, matchingRefs)
  for (const ref of matchingRefs) {
    const decision = await repository.retrieveDecision(tenantId, ref.decisionId)
    if (decision) {
      out.push({
        reference: await resolveReferenceTarget(
          organizationId,
          tenantId,
          ref,
          access,
          phases
        ),
        decision: serializeDecision(decision) as Decision,
      })
    }
  }

  return { data: out, error: null }
}

export async function syncDecisionMentions(
  tenantId: string,
  source: {
    targetType: 'brief' | 'plan' | 'doc'
    targetId: string
    projectId: string
    planId: string | null
    markdown: string
    relation?: 'governs' | 'documents'
  },
  actor?: {
    userId: string | null
    executionId: string | null
  }
): Promise<void> {
  try {
    const relation = source.relation ?? 'governs'
    const mentions = parseDecisionMentions(source.markdown)
    const resolvedDecisionIds: string[] = []

    for (const mention of mentions) {
      let decision: DecisionRow | null = null
      if (mention.planKey) {
        const plan = await findPlanByKey(
          tenantId,
          source.projectId,
          mention.planKey
        )
        if (plan) {
          decision = await repository.retrieveDecisionByNumber(
            tenantId,
            plan.id,
            mention.number
          )
        }
      } else {
        if (source.planId && !mention.projectNumber) {
          decision = await repository.retrieveDecisionByNumber(
            tenantId,
            source.planId,
            mention.number
          )
        } else {
          decision = await repository.retrieveDecisionByNumber(
            tenantId,
            { projectId: source.projectId },
            mention.number
          )
        }
      }

      if (decision && !resolvedDecisionIds.includes(decision.id)) {
        resolvedDecisionIds.push(decision.id)
      }
    }

    for (const decisionId of resolvedDecisionIds) {
      await repository.upsertDecisionReference({
        tenantId,
        decisionId,
        targetType: source.targetType,
        targetId: source.targetId,
        targetBlockId: '',
        relation,
        provenance: 'parsed',
        createdByUserId: actor?.userId ?? null,
        createdByExecutionId: actor?.executionId ?? null,
      })
    }

    await repository.deleteParsedReferencesExcept(
      tenantId,
      source.targetType,
      source.targetId,
      resolvedDecisionIds,
      relation
    )
  } catch (error) {
    log.warn({ error }, 'Failed to sync decision mentions')
  }
}

export async function markDecisionDocsStale(
  tenantId: string,
  decisionId: string
): Promise<number> {
  try {
    const references = await repository.listDecisionReferences(
      tenantId,
      decisionId
    )
    const docRefs = references.filter((ref) => ref.targetType === 'doc')
    let total = 0
    for (const ref of docRefs) {
      total += await markSectionsPossiblyStale(
        tenantId,
        ref.targetId,
        ref.targetBlockId || null
      )
    }
    return total
  } catch (error) {
    log.warn({ error, decisionId }, 'Failed to mark decision docs stale')
    return 0
  }
}
