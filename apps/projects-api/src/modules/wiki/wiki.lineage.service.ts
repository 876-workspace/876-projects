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
import * as wiki from './wiki.service.js'
import * as repository from './wiki.lineage.repository.js'

export async function supersede(
  organizationId: string,
  projectRef: string,
  successorRef: string,
  body: unknown
) {
  const input = planSupersedeSchema.parse(body)
  const page = await wiki.retrievePage(organizationId, projectRef, successorRef)
  if (page.error) return page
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
      createdAt: Number(result.lineage.createdAt),
    }),
    error: null,
  }
}

export async function lineage(
  organizationId: string,
  projectRef: string,
  pageRef: string
) {
  const page = await wiki.retrievePage(organizationId, projectRef, pageRef)
  if (page.error) return page
  const rows = await repository.listPlanLineage(
    page.data.tenantId,
    page.data.projectId,
    page.data.id
  )
  return {
    data: {
      items: rows
        .slice(0, 100)
        .map((row) =>
          planLineageSchema.parse({
            ...row,
            object: 'projects.plan-lineage',
            createdAt: Number(row.createdAt),
          })
        ),
      hasMore: rows.length > 100,
      totalCount: null,
    },
    error: null,
  }
}
