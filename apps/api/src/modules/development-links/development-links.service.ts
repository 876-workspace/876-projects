import { getError, type ProjectsError } from '../../http/errors.js'
import type { Prisma } from '../../db/generated/prisma/client.js'
import { generateId } from '../../platform/ids.js'
import { nowUnixSeconds, toDbUnixSeconds } from '../../platform/timestamps.js'
import * as delivery from '../delivery/index.js'
import * as issues from '../issues/index.js'
import * as tenants from '../tenants/index.js'
import * as repository from './development-links.repository.js'

/**
 * GitHub links use the provider's own id (PR number, commit SHA) so a manual
 * link and a webhook link for the same object are one row, and one tombstone.
 */
export function canonicalExternalId(kind: string, url: string): string | null {
  const pull = /^https:\/\/github\.com\/[^/]+\/[^/]+\/pull\/(\d+)$/.exec(url)
  if (kind === 'pull-request' && pull) return pull[1]!
  const commit =
    /^https:\/\/github\.com\/[^/]+\/[^/]+\/commit\/([a-f0-9]{40,64})$/i.exec(
      url
    )
  if (kind === 'commit' && commit) return commit[1]!
  return null
}

/** Internal evidence reader; the calling service authorizes the Runs. */
export function listRunDevelopmentEvidence(
  tenantId: string,
  runIds: string[],
  executionIds: string[],
  transaction?: Prisma.TransactionClient
) {
  return repository.listRunDevelopmentEvidence(
    tenantId,
    runIds,
    executionIds,
    transaction
  )
}

export function findRunPullRequest(
  tenantId: string,
  runId: string,
  repositoryId?: string | null
) {
  return repository.findRunPullRequest(tenantId, runId, repositoryId)
}

export function listPullRequestRuns(
  tenantId: string,
  repositoryId: string,
  url: string
) {
  return repository.listPullRequestRuns(tenantId, repositoryId, url)
}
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
  runId: string | null | undefined,
  executionId: string | null | undefined,
  repositoryId: string | null | undefined
): Promise<ProjectsError | null> {
  if (repositoryId) {
    const result = await delivery.retrieveRepository(
      organizationId,
      repositoryId
    )
    if (result.error !== null) return result.error
  }
  if (runId) {
    const result = await delivery.retrieveRun(organizationId, runId)
    if (result.error !== null) return result.error
    if (result.data.issueId !== issueId)
      return getError('projects/development-link-run-mismatch')
  }
  if (!executionId) return null
  const execution = await delivery.retrieveExecution(
    organizationId,
    executionId
  )
  if (execution.error !== null) return execution.error
  if (runId && execution.data.runId !== runId)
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
    body.runId,
    body.executionId,
    body.repositoryId
  )
  if (attribution !== null) return { data: null, error: attribution }
  const now = toDbUnixSeconds(nowUnixSeconds())
  const externalId =
    body.externalId ?? canonicalExternalId(body.kind, body.url) ?? body.url
  // A manual relink lifts any tombstone left by an earlier unlink.
  await repository.clearSuppression(
    resolved.tenant.id,
    issue.id,
    body.kind,
    externalId
  )
  const row = await repository.upsert({
    id: generateId('developmentLink'),
    tenantId: resolved.tenant.id,
    workItemId: issue.id,
    kind: body.kind,
    url: body.url,
    label: body.label ?? null,
    externalId,
    tier: body.tier ?? 'relation',
    referenceSource: 'manual',
    state: body.state ?? null,
    runId: body.runId ?? null,
    executionId: body.executionId ?? null,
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
  const effectiveRunId = body.runId !== undefined ? body.runId : existing.runId
  const effectiveExecutionId =
    body.executionId !== undefined ? body.executionId : existing.executionId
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
    ...(body.runId !== undefined ? { runId: body.runId } : {}),
    ...(body.executionId !== undefined
      ? { executionId: body.executionId }
      : {}),
    ...(body.repositoryId !== undefined
      ? { repositoryId: body.repositoryId }
      : {}),
    ...(body.metadata !== undefined ? { metadata: body.metadata } : {}),
    ...(body.tier !== undefined ? { tier: body.tier } : {}),
    updatedAt: toDbUnixSeconds(nowUnixSeconds()),
  })
  return { data: serializeDevelopmentLink(row), error: null }
}

export async function remove(
  organizationId: string,
  id: string,
  actor = 'system'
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
  // Unlinking a GitHub object leaves a tombstone so the next webhook for the
  // same branch, pull request or commit does not relink it.
  if (existing.url.startsWith('https://github.com/'))
    await repository.suppress({
      id: generateId('developmentLinkSuppression'),
      tenantId: resolved.tenant.id,
      workItemId: existing.workItemId,
      kind: existing.kind,
      externalId: existing.externalId,
      createdBy: actor,
      createdAt: toDbUnixSeconds(nowUnixSeconds()),
    })
  return {
    data: { object: 'development-link', id, deleted: true },
    error: null,
  }
}

/** Resolves Issue keys and their old aliases; unknown keys are left out. */
export function resolveIssueIdentifiers(
  tenantId: string,
  identifiers: readonly string[]
) {
  return repository.resolveIssuesByIdentifiers(tenantId, identifiers)
}

/** Internal reader for the final-PR gate. */
export function listLinkedPullRequests(tenantId: string, workItemId: string) {
  return repository.listLinkedPullRequests(tenantId, workItemId)
}

/** Internal reader for cancel-closes-PR. */
export function listExclusivelyLinkedOpenPullRequests(
  tenantId: string,
  workItemId: string
) {
  return repository.listExclusivelyLinkedOpenPullRequests(tenantId, workItemId)
}

/** Resolves a GitHub account to its linked Projects user, or null. */
export function resolveUserByGitHubId(
  tenantId: string,
  githubUserId: string
): Promise<string | null> {
  return repository.findAuthorUserIdByGitHubId(tenantId, githubUserId)
}
