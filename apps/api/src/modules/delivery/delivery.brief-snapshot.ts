import { type BriefSnapshot } from '@876/projects'
import { resolveForProject } from '../preferences/index.js'
import * as repository from './delivery.repository.js'
import { serializeDecision } from './delivery.serializers.js'
import { nowUnixSeconds } from '../../platform/timestamps.js'
import { resolveEnabledTenant, resolveRun } from './delivery.service.js'
import { providers } from '../../providers/index.js'
import {
  modelGuidanceForExecution,
  resolve as resolveGuidanceService,
} from '../guidance/guidance.service.js'
import { workIntentByBriefKind } from './delivery.context-service.js'
import { getLogger } from '../../platform/logger.js'

const log = getLogger('brief-snapshot')

export async function takeBriefSnapshot(
  organizationId: string,
  tenantId: string,
  brief: { id: string; phaseId: string | null },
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

    const decisionsById = new Map<
      string,
      { id: string; displayId: string | null; revision: number }
    >()

    const references = await repository.listReferencesToTarget(
      tenantId,
      'brief',
      brief.id
    )
    for (const ref of references) {
      const dec = await repository.retrieveDecision(tenantId, ref.decisionId)
      if (dec) {
        const serialized = serializeDecision(dec)
        decisionsById.set(dec.id, {
          id: dec.id,
          displayId: serialized.displayId,
          revision: serialized.currentRevision,
        })
      }
    }

    if (brief.phaseId) {
      const phaseDecisions = await repository.listDecisionsByScope(tenantId, {
        phaseId: brief.phaseId,
      })
      for (const dec of phaseDecisions) {
        if (dec.status === 'accepted') {
          const serialized = serializeDecision(dec)
          if (!decisionsById.has(dec.id)) {
            decisionsById.set(dec.id, {
              id: dec.id,
              displayId: serialized.displayId,
              revision: serialized.currentRevision,
            })
          }
        }
      }
    }

    const decisions = Array.from(decisionsById.values()).sort(
      (a, b) =>
        (a.displayId ?? '').localeCompare(b.displayId ?? '') ||
        a.id.localeCompare(b.id)
    )

    return {
      takenAt,
      preferences,
      decisions,
      guidance: [],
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

    let modelGuidanceOn = false
    try {
      const capabilities =
        await providers.runtimeFeatures.getCapabilities(organizationId)
      modelGuidanceOn = Boolean(capabilities?.modelGuidance)
    } catch {
      modelGuidanceOn = false
    }
    if (!modelGuidanceOn) return []

    const execution = await repository.retrieveExecution(
      tenant.data.id,
      executionId
    )
    if (!execution) return []

    const run = await resolveRun(tenant.data.id, execution.runId)
    if (run.error || !run.data) return []

    let workIntent:
      | 'investigation'
      | 'planning'
      | 'implementation'
      | 'review'
      | 'verification' = 'implementation'
    if (execution.briefId) {
      const brief = await repository.retrieveBrief(
        tenant.data.id,
        execution.briefId
      )
      if (brief?.kind && brief.kind in workIntentByBriefKind) {
        workIntent =
          workIntentByBriefKind[
            brief.kind as keyof typeof workIntentByBriefKind
          ]
      }
    }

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
      const resolveResult = await resolveGuidanceService(organizationId, {
        channel: 'stable',
        role: 'worker',
        workIntent,
        projectId: run.data.projectId,
      })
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

    const combined: Array<{ slug: string; revisionId: string; kind: string }> =
      []
    const seen = new Set<string>()
    for (const item of [...harnessGuides, ...modelGuides]) {
      if (!seen.has(item.slug)) {
        seen.add(item.slug)
        combined.push(item)
      }
    }
    return combined
  } catch {
    return []
  }
}
