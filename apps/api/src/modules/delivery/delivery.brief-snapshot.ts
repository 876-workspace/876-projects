import { briefSnapshotSchema, type BriefSnapshot } from '@876/projects'
import { resolveDocsPolicy } from '../docs/docs.policy.js'
import { guidanceResolveInputSchema } from '@876/projects/guidance'
import type { Prisma } from '../../db/generated/prisma/client.js'
import { resolveForProject } from '../preferences/index.js'
import * as repository from './delivery.repository.js'
import { serializeDecision } from './delivery.serializers.js'
import { nowUnixSeconds } from '../../platform/timestamps.js'
import { resolveEnabledTenant, resolveRun } from './delivery.service.js'
import {
  modelGuidanceEnabled,
  modelGuidanceForExecution,
  resolve as resolveGuidanceService,
} from '../guidance/guidance.service.js'
import { getLogger } from '../../platform/logger.js'

const log = getLogger('brief-snapshot')

const workIntentByBriefKind = {
  research: 'investigation',
  design: 'planning',
  plan: 'planning',
  implementation: 'implementation',
  review: 'review',
  verification: 'verification',
  documentation: 'documentation',
  other: 'implementation',
} as const

export type BriefWorkIntent =
  (typeof workIntentByBriefKind)[keyof typeof workIntentByBriefKind]

/** Work intent guidance is resolved for, from a Brief's kind. */
export function workIntentForBriefKind(
  kind: string | null | undefined
): BriefWorkIntent {
  return kind && kind in workIntentByBriefKind
    ? workIntentByBriefKind[kind as keyof typeof workIntentByBriefKind]
    : 'implementation'
}

/** The stored snapshot when it is valid; anything else counts as no snapshot. */
export function parseBriefSnapshot(raw: unknown): BriefSnapshot | null {
  const parsed = briefSnapshotSchema.safeParse(raw)
  return parsed.success ? parsed.data : null
}

/** A validated snapshot as the JSON column value. */
export function snapshotJson(snapshot: BriefSnapshot): Prisma.InputJsonValue {
  return JSON.parse(JSON.stringify(snapshot)) as Prisma.InputJsonValue
}

/**
 * Decisions that bind a Brief at their current revisions: those that reference
 * it, plus the accepted Decisions of its Phase, ordered by display id.
 */
export async function gatherBriefDecisions(
  tenantId: string,
  brief: { id: string; phaseId: string | null }
): Promise<BriefSnapshot['decisions']> {
  const byId = new Map<string, BriefSnapshot['decisions'][number]>()
  const pin = (row: Parameters<typeof serializeDecision>[0]) => {
    const serialized = serializeDecision(row)
    byId.set(row.id, {
      id: row.id,
      displayId: serialized.displayId ?? null,
      revision: serialized.currentRevision ?? 1,
    })
  }
  const references = await repository.listReferencesToTarget(
    tenantId,
    'brief',
    brief.id
  )
  for (const ref of references) {
    const dec = await repository.retrieveDecision(tenantId, ref.decisionId)
    if (dec) pin(dec)
  }
  if (brief.phaseId) {
    const phaseDecisions = await repository.listDecisionsByScope(tenantId, {
      phaseId: brief.phaseId,
    })
    for (const dec of phaseDecisions) {
      if (dec.status === 'accepted' && !byId.has(dec.id)) pin(dec)
    }
  }
  return Array.from(byId.values()).sort(
    (a, b) =>
      (a.displayId ?? '').localeCompare(b.displayId ?? '') ||
      a.id.localeCompare(b.id)
  )
}

export type SnapshotGuidanceEntry = {
  slug: string
  revisionId: string
  kind: string
}

/** Combine pinned guidance revisions without overwriting an earlier entry for the same slug. */
export function mergeSnapshotGuidance(
  first: readonly SnapshotGuidanceEntry[],
  second: readonly SnapshotGuidanceEntry[]
): SnapshotGuidanceEntry[] {
  const combined: SnapshotGuidanceEntry[] = []
  const seen = new Set<string>()
  for (const item of [...first, ...second]) {
    if (!seen.has(item.slug)) {
      seen.add(item.slug)
      combined.push(item)
    }
  }
  return combined
}

export async function takeBriefSnapshot(
  organizationId: string,
  tenantId: string,
  brief: { id: string; phaseId: string | null; kind?: string | null },
  projectId: string
): Promise<BriefSnapshot | null> {
  const takenAt = nowUnixSeconds()
  try {
    const preferences = await resolveForProject(organizationId, projectId, [
      'writing.style',
      'briefs.detailLevel',
      'reports.style',
      'delegation.briefSizeLimits',
    ])
    // The read has logged why; the context builder reads the live settings.
    if (preferences.error !== null) return null
    const docsPolicy = await resolveDocsPolicy(tenantId, projectId)

    const decisions = await gatherBriefDecisions(tenantId, brief)

    let guidance: SnapshotGuidanceEntry[] = []
    try {
      const resolved = await resolveGuidanceService(
        organizationId,
        guidanceResolveInputSchema.parse({
          channel: 'stable',
          role: 'worker',
          workIntent: workIntentForBriefKind(brief.kind),
          projectId,
        })
      )
      if (resolved && !('code' in resolved)) {
        guidance = mergeSnapshotGuidance(
          [
            ...resolved.required,
            ...resolved.recommended,
            ...resolved.optional,
          ].map((item) => ({
            slug: item.slug,
            revisionId: item.revisionId,
            kind: item.kind,
          })),
          []
        )
      }
    } catch {
      // Keep preferences and decisions if guidance resolution fails during snapshot.
    }

    return {
      takenAt,
      preferences: preferences.data,
      docsDepth: docsPolicy.depth,
      docsGate: docsPolicy.gate,
      decisions,
      guidance,
    }
  } catch (error) {
    // No snapshot is better than an empty one: an empty snapshot would hide
    // the live settings and Decisions that the context builder falls back to.
    log.warn(
      { err: error, briefId: brief.id },
      'brief snapshot could not be taken'
    )
    return null
  }
}

export async function deliveredGuidance(
  organizationId: string,
  executionId: string
): Promise<Array<{ slug: string; revisionId: string; kind: string }>> {
  try {
    const tenant = await resolveEnabledTenant(organizationId)
    if (tenant.error) return []

    if (!(await modelGuidanceEnabled(organizationId))) return []

    const execution = await repository.retrieveExecution(
      tenant.data.id,
      executionId
    )
    if (!execution) return []

    const run = await resolveRun(tenant.data.id, execution.runId)
    if (run.error || !run.data) return []

    const brief = execution.briefId
      ? await repository.retrieveBrief(tenant.data.id, execution.briefId)
      : null
    const workIntent = workIntentForBriefKind(brief?.kind)

    const modelGuidesResult = await modelGuidanceForExecution(organizationId, {
      executionId,
      projectId: run.data.projectId,
      workIntent,
    })

    let harnessGuides: Array<{
      slug: string
      revisionId: string
      kind: string
    }> = []
    try {
      // No executionId: resolving with one records an exposure for every
      // revision, before the worker has seen any of them.
      const resolveResult = await resolveGuidanceService(
        organizationId,
        guidanceResolveInputSchema.parse({
          channel: 'stable',
          role: 'worker',
          workIntent,
          projectId: run.data.projectId,
        })
      )
      if (!('code' in resolveResult)) {
        const all = [
          ...resolveResult.required,
          ...resolveResult.recommended,
          ...resolveResult.optional,
        ]
        harnessGuides = all
          .filter((item) => item.kind === 'harness-guide')
          .map((item) => ({
            slug: item.slug,
            revisionId: item.revisionId,
            kind: item.kind,
          }))
      }
    } catch {
      // ignore
    }

    const modelGuides = (modelGuidesResult?.guidance ?? []).map((item) => ({
      slug: item.slug,
      revisionId: item.revisionId,
      kind: item.kind,
    }))

    return mergeSnapshotGuidance(harnessGuides, modelGuides)
  } catch {
    return []
  }
}
