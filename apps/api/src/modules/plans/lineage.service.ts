import {
  actorProvenanceSchema,
  planLineageSchema,
  planSupersedeSchema,
  type ActorProvenance,
} from '@876/projects/contracts'
import { getError } from '../../http/errors.js'
import { nowUnixSeconds, toDbUnixSeconds } from '../../platform/timestamps.js'
import { validateExecutionAuthor } from '../collaboration/index.js'
import * as delivery from '../delivery/index.js'
import { planLineage, retrievePage } from './plans.service.js'
import * as repository from './lineage.repository.js'

export async function supersede(
  organizationId: string,
  projectRef: string,
  successorRef: string,
  body: unknown
) {
  const requested = planSupersedeSchema.parse(body)
  const page = await retrievePage(organizationId, projectRef, successorRef)
  if (page.error) return page
  const input =
    requested.targetType === 'project' && requested.targetId === projectRef
      ? { ...requested, targetId: page.data.projectId }
      : requested
  if (!input.authorUserId && !input.authorExecutionId)
    return {
      data: null,
      error: getError('projects/invalid-request', {
        description: 'Supersession requires an attributed actor.',
      }),
    }
  const invalid = await validateExecutionAuthor(
    organizationId,
    page.data.projectId,
    null,
    input.authorExecutionId
  )
  if (invalid) return { data: null, error: invalid }
  let provenance: ActorProvenance = {
    principalUserId: input.authorUserId ?? null,
    actorKind: input.authorExecutionId ? 'ai' : 'human',
    submittedVia: {
      harness: null,
      harnessVersion: null,
      provider: null,
      model: null,
    },
    draftedBy: null,
    attestation: 'declared',
    executionId: input.authorExecutionId ?? null,
    runId: null,
    source: 'api',
  }
  if (input.authorExecutionId) {
    const execution = await delivery.retrieveExecution(
      organizationId,
      input.authorExecutionId
    )
    if (execution.error) return execution
    provenance = actorProvenanceSchema.parse({
      ...provenance,
      runId: execution.data.runId,
      submittedVia: {
        harness: execution.data.harnessKey,
        harnessVersion: execution.data.harnessVersion,
        provider: execution.data.modelProviderKey,
        model: execution.data.rawModelIdentifier ?? execution.data.modelKey,
      },
    })
  }
  const result = await repository.supersedePlan(
    page.data.tenantId,
    page.data.projectId,
    page.data.id,
    input,
    provenance,
    toDbUnixSeconds(nowUnixSeconds())
  )
  if (result.error)
    return {
      data: null,
      error: getError('projects/invalid-request', {
        description: result.error,
      }),
    }
  return {
    data: planLineageSchema.parse({
      ...result.lineage,
      object: 'projects.plan-lineage',
      tenantId: page.data.tenantId,
      projectId: page.data.projectId,
      targetType: input.targetType,
      targetId: input.targetId,
      createdAt: Number(result.lineage.createdAt),
    }),
    error: null,
  }
}

export async function lineage(
  organizationId: string,
  projectRef: string,
  planId: string
) {
  return planLineage(organizationId, projectRef, planId)
}
