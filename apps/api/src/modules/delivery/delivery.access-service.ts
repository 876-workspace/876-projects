import { getError } from '../../http/errors.js'
import { generateId } from '../../platform/ids.js'
import { nowUnixSeconds, toDbUnixSeconds } from '../../platform/timestamps.js'
import { retrieve as retrieveIssue } from '../issues/index.js'
import { evaluateLauncherProjectCeiling } from '../software/project-access.js'
import * as repository from './delivery.repository.js'
import {
  resolveEnabledTenant,
  resolveRun,
  type ServiceResult,
} from './delivery.service.js'
import type {
  CreateAccessRequestBody,
  DecideAccessRequestBody,
} from './delivery.schemas.js'
import { produceChildQuestionNotice } from './delivery.notice-service.js'

export async function createAccessRequest(
  organizationId: string,
  executionId: string,
  tokenId: string,
  input: CreateAccessRequestBody
): Promise<ServiceResult<{ id: string; status: string }>> {
  const tenant = await resolveEnabledTenant(organizationId)
  if (tenant.error) return tenant
  const execution = await repository.retrieveExecution(
    tenant.data.id,
    executionId
  )
  if (!execution?.parentExecutionId)
    return { data: null, error: getError('projects/execution-not-found') }
  const run = await resolveRun(tenant.data.id, execution.runId)
  if (run.error) return run
  const issue = await retrieveIssue(organizationId, input.issueId)
  if (issue.error) return { data: null, error: getError('projects/forbidden') }
  const access =
    input.capability === 'issue.read'
      ? 'read'
      : [
            'issue.comment.write',
            'issue.transition.assigned',
            'issue.transition',
          ].includes(input.capability)
        ? 'write'
        : 'capability'
  if (issue.data.projectId !== run.data.projectId) {
    // Another project: only a capability request, and only for an Issue the
    // person who launched the Run can read. A request for one Issue there
    // could not be honoured, because approval stays inside the Run project.
    if (
      access !== 'capability' ||
      !issue.data.projectId ||
      !run.data.createdByUserId
    )
      return { data: null, error: getError('projects/forbidden') }
    const ceiling = await evaluateLauncherProjectCeiling(
      organizationId,
      tenant.data.id,
      issue.data.projectId,
      { userId: run.data.createdByUserId },
      'read'
    )
    if (!ceiling.allowed)
      return { data: null, error: getError('projects/forbidden') }
  }
  const request = await repository.createAccessRequest({
    id: generateId('delegationAccessRequest'),
    tenantId: tenant.data.id,
    executionId,
    parentExecutionId: execution.parentExecutionId,
    tokenId,
    issueId: issue.data.id,
    capability: input.capability,
    access,
    reason: input.reason,
    createdAt: toDbUnixSeconds(nowUnixSeconds()),
  })
  const execContext =
    (await repository.retrieveExecutionWithContext(
      tenant.data.id,
      executionId
    )) ?? execution
  await produceChildQuestionNotice({
    tenantId: tenant.data.id,
    execution: { ...execContext, taskId: execContext.taskId ?? null },
    request: {
      id: request.id,
      capability: input.capability,
      reason: input.reason,
    },
    issueKey: issue.data.identifier,
  })
  return { data: { id: request.id, status: request.status }, error: null }
}

export async function retrieveAccessRequest(
  organizationId: string,
  id: string
) {
  const tenant = await resolveEnabledTenant(organizationId)
  if (tenant.error) return tenant
  const request = await repository.retrieveAccessRequest(tenant.data.id, id)
  return request
    ? { data: request, error: null }
    : { data: null, error: getError('projects/invalid-request') }
}

export async function decideAccessRequest(
  organizationId: string,
  requestId: string,
  input: DecideAccessRequestBody
): Promise<ServiceResult<{ status: string }>> {
  const tenant = await resolveEnabledTenant(organizationId)
  if (tenant.error) return tenant
  const request = await repository.retrieveAccessRequest(
    tenant.data.id,
    requestId
  )
  if (!request || request.parentExecutionId !== input.parentExecutionId)
    return { data: null, error: getError('projects/forbidden') }
  const execution = await repository.retrieveExecution(
    tenant.data.id,
    request.executionId
  )
  if (!execution)
    return { data: null, error: getError('projects/execution-not-found') }
  const result = await repository.decideAccessRequest({
    tenantId: tenant.data.id,
    runId: execution.runId,
    requestId,
    parentExecutionId: input.parentExecutionId,
    approve: input.approve,
    reason: input.reason ?? null,
    timestamp: toDbUnixSeconds(nowUnixSeconds()),
  })
  if (result === 'not-found' || result === 'conflict')
    return {
      data: null,
      error: getError('projects/invalid-request', {
        description:
          'Access request is no longer pending or its credential is unavailable.',
      }),
    }
  return { data: { status: result }, error: null }
}
