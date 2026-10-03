import { getError, type ProjectsError } from '../../http/errors.js'
import { generateId } from '../../platform/ids.js'
import { nowUnixSeconds, toDbUnixSeconds } from '../../platform/timestamps.js'
import * as delivery from '../delivery/index.js'
import * as issues from '../issues/index.js'
import * as tenants from '../tenants/index.js'
import * as repository from './development-links.repository.js'
import type {
  CreateDevelopmentLinkBody,
  UpdateDevelopmentLinkBody,
} from './development-links.schemas.js'
import {
  serializeDevelopmentLink,
  type SerializedDevelopmentLink,
} from './development-links.serializers.js'

type ServiceResult<T> =
  { data: T; error: null } | { data: null; error: ProjectsError }

async function resolveTenant(organizationId: string) {
  const tenant = await tenants.resolveTenant(organizationId)
  if (!tenant)
    return { tenant: null, error: getError('projects/tenant-not-found') }
  return { tenant, error: null }
}

async function resolveIssue(organizationId: string, issueRef: string) {
  const result = await issues.retrieve(organizationId, issueRef)
  return result.error === null ? result.data : null
}

async function validateAttribution(
  organizationId: string,
  issueId: string,
  implementationRunId: string | null | undefined,
  agentExecutionId: string | null | undefined,
  repositoryId: string | null | undefined
): Promise<ProjectsError | null> {
  if (repositoryId) {
    const result = await delivery.retrieveRepository(
      organizationId,
      repositoryId
    )
    if (result.error !== null) return result.error
  }
  if (implementationRunId) {
    const result = await delivery.retrieveRun(
      organizationId,
      implementationRunId
    )
    if (result.error !== null) return result.error
    if (result.data.issueId !== issueId)
      return getError('projects/development-link-run-mismatch')
  }
  if (!agentExecutionId) return null
  const execution = await delivery.retrieveExecution(
    organizationId,
    agentExecutionId
  )
  if (execution.error !== null) return execution.error
  if (implementationRunId && execution.data.runId !== implementationRunId)
    return getError('projects/development-link-execution-mismatch')
  const run = await delivery.retrieveRun(organizationId, execution.data.runId)
  if (run.error !== null) return run.error
  if (run.data.issueId !== issueId)
    return getError('projects/development-link-execution-mismatch')
  return null
}

export async function list(
  organizationId: string,
  issueRef: string
): Promise<ServiceResult<SerializedDevelopmentLink[]>> {
  const resolved = await resolveTenant(organizationId)
  if (resolved.error !== null) return { data: null, error: resolved.error }
  const issue = await resolveIssue(organizationId, issueRef)
  if (!issue) return { data: null, error: getError('projects/issue-not-found') }
  const rows = await repository.list(resolved.tenant.id, issue.id)
  return { data: rows.map(serializeDevelopmentLink), error: null }
}

export async function create(
  organizationId: string,
  issueRef: string,
  body: CreateDevelopmentLinkBody
): Promise<ServiceResult<SerializedDevelopmentLink>> {
  const resolved = await resolveTenant(organizationId)
  if (resolved.error !== null) return { data: null, error: resolved.error }
  const issue = await resolveIssue(organizationId, issueRef)
  if (!issue) return { data: null, error: getError('projects/issue-not-found') }
  const attribution = await validateAttribution(
    organizationId,
    issue.id,
    body.implementationRunId,
    body.agentExecutionId,
    body.repositoryId
  )
  if (attribution !== null) return { data: null, error: attribution }
  const now = toDbUnixSeconds(nowUnixSeconds())
  const row = await repository.upsert({
    id: generateId('developmentLink'),
    tenantId: resolved.tenant.id,
    workItemId: issue.id,
    kind: body.kind,
    url: body.url,
    label: body.label ?? null,
    externalId: body.externalId ?? body.url,
    state: body.state ?? null,
    implementationRunId: body.implementationRunId ?? null,
    agentExecutionId: body.agentExecutionId ?? null,
    repositoryId: body.repositoryId ?? null,
    metadata: body.metadata ?? null,
    createdAt: now,
    updatedAt: now,
  })
  return { data: serializeDevelopmentLink(row), error: null }
}

export async function update(
  organizationId: string,
  id: string,
  body: UpdateDevelopmentLinkBody
): Promise<ServiceResult<SerializedDevelopmentLink>> {
  const resolved = await resolveTenant(organizationId)
  if (resolved.error !== null) return { data: null, error: resolved.error }
  const existing = await repository.retrieve(resolved.tenant.id, id)
  if (!existing)
    return {
      data: null,
      error: getError('projects/development-link-not-found'),
    }
  const issue = await resolveIssue(organizationId, existing.workItemId)
  if (!issue) return { data: null, error: getError('projects/issue-not-found') }
  const effectiveRunId =
    body.implementationRunId !== undefined
      ? body.implementationRunId
      : existing.implementationRunId
  const effectiveExecutionId =
    body.agentExecutionId !== undefined
      ? body.agentExecutionId
      : existing.agentExecutionId
  const attribution = await validateAttribution(
    organizationId,
    issue.id,
    effectiveRunId,
    effectiveExecutionId,
    body.repositoryId !== undefined ? body.repositoryId : existing.repositoryId
  )
  if (attribution !== null) return { data: null, error: attribution }
  const row = await repository.update(resolved.tenant.id, id, {
    ...(body.label !== undefined ? { label: body.label } : {}),
    ...(body.state !== undefined ? { state: body.state } : {}),
    ...(body.implementationRunId !== undefined
      ? { implementationRunId: body.implementationRunId }
      : {}),
    ...(body.agentExecutionId !== undefined
      ? { agentExecutionId: body.agentExecutionId }
      : {}),
    ...(body.repositoryId !== undefined
      ? { repositoryId: body.repositoryId }
      : {}),
    ...(body.metadata !== undefined ? { metadata: body.metadata } : {}),
    updatedAt: toDbUnixSeconds(nowUnixSeconds()),
  })
  return { data: serializeDevelopmentLink(row), error: null }
}

export async function remove(
  organizationId: string,
  id: string
): Promise<
  ServiceResult<{ object: 'development-link'; id: string; deleted: true }>
> {
  const resolved = await resolveTenant(organizationId)
  if (resolved.error !== null) return { data: null, error: resolved.error }
  const existing = await repository.retrieve(resolved.tenant.id, id)
  if (!existing)
    return {
      data: null,
      error: getError('projects/development-link-not-found'),
    }
  await repository.hardDelete(resolved.tenant.id, id)
  return {
    data: { object: 'development-link', id, deleted: true },
    error: null,
  }
}
