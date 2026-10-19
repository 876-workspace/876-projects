import { getError } from '../../http/errors.js'
import { createHash } from 'node:crypto'
import type { ServiceResult } from '../../http/result.js'
import { generateId } from '../../platform/ids.js'
import {
  nowUnixSeconds,
  nullableToDbUnixSeconds,
  toDbUnixSeconds,
} from '../../platform/timestamps.js'
import { resolveEnabledTenant } from '../delivery/index.js'
import * as repository from './harness-session.repository.js'
import * as projects from '../projects/index.js'
import {
  retrieveRepository,
  listProjectRepositories,
} from '../delivery/index.js'
import type { HarnessSessionRow } from './harness-session.serializers.js'
import {
  serializeHarnessSession,
  type SerializedHarnessSession,
} from './harness-session.serializers.js'
import type { CreateSessionBody } from './harness-session.schemas.js'

function now() {
  return toDbUnixSeconds(nowUnixSeconds())
}

export async function findNativeSessions(
  tenantId: string,
  externalSessionId: string
) {
  const rows = await repository.findNativeSessions(tenantId, externalSessionId)
  return rows.map(serializeHarnessSession)
}

function protectedMetadata(
  input: Record<string, unknown> | null | undefined,
  existing: Record<string, unknown> | null = null
) {
  if (input === undefined) return existing
  const metadata = { ...existing, ...input }
  delete metadata.leaseObservedAt
  delete metadata.leaseTokenHash
  delete metadata.leaseExecutionId
  delete metadata.authorizationIssueId
  delete metadata.admittedWork
  if (existing?.admittedWork !== undefined)
    metadata.admittedWork = existing.admittedWork
  if (existing?.authorizationIssueId !== undefined)
    metadata.authorizationIssueId = existing.authorizationIssueId
  if (existing?.leaseObservedAt !== undefined)
    metadata.leaseObservedAt = existing.leaseObservedAt
  if (existing?.leaseTokenHash !== undefined)
    metadata.leaseTokenHash = existing.leaseTokenHash
  if (existing?.leaseExecutionId !== undefined)
    metadata.leaseExecutionId = existing.leaseExecutionId
  return Object.keys(metadata).length ? metadata : null
}

// Identity fields: a resume carrying different identity is a different
// session reusing a sourceRef and must conflict, while harness version and
// client telemetry may drift across heartbeats and are refreshed on resume.
function sameSessionIntent(
  existing: HarnessSessionRow,
  body: CreateSessionBody
) {
  return (
    existing.projectId === (body.projectId ?? null) &&
    existing.repositoryId === (body.repositoryId ?? null) &&
    existing.userId === (body.userId ?? null) &&
    existing.harnessKey === (body.harnessKey ?? null) &&
    existing.externalSessionId === (body.externalSessionId ?? null) &&
    existing.parentSessionId === (body.parentSessionId ?? null)
  )
}

export type CreateOrResumeSessionResult = {
  session: SerializedHarnessSession
  created: boolean
}

export async function createOrResumeSession(
  organizationId: string,
  body: CreateSessionBody
): Promise<ServiceResult<CreateOrResumeSessionResult>> {
  const tenantResolution = await resolveEnabledTenant(organizationId)
  if (tenantResolution.error !== null)
    return { data: null, error: tenantResolution.error }
  const tenantId = tenantResolution.data.id
  if (body.projectId) {
    const project = await projects.resolveProject(tenantId, body.projectId)
    if (!project)
      return { data: null, error: getError('projects/project-not-found') }
    body = { ...body, projectId: project.id }
  }
  if (body.repositoryId) {
    const repositoryResult = await retrieveRepository(
      organizationId,
      body.repositoryId
    )
    if (repositoryResult.error !== null)
      return { data: null, error: repositoryResult.error }
    if (body.projectId) {
      const links = await listProjectRepositories(
        organizationId,
        body.projectId
      )
      if (links.error !== null) return { data: null, error: links.error }
      if (!links.data.some((link) => link.repositoryId === body.repositoryId))
        return {
          data: null,
          error: getError('projects/invalid-request', {
            description: 'The repository is not linked to this project.',
          }),
        }
    }
  }
  if (!body.sourceRef && body.harnessKey && body.externalSessionId) {
    const identity = JSON.stringify([
      body.externalSessionId,
      body.projectId ?? null,
      body.repositoryId ?? null,
      body.userId ?? null,
      body.parentSessionId ?? null,
    ])
    body = {
      ...body,
      sourceRef: `${body.harnessKey}:${createHash('sha256').update(identity).digest('hex')}`,
    }
  }
  if (body.sourceRef) {
    const existing = await repository.retrieveSessionBySourceRef(
      tenantId,
      body.sourceRef
    )
    if (existing) {
      if (!sameSessionIntent(existing, body))
        return {
          data: null,
          error: getError('projects/harness-session-source-conflict'),
        }
      const timestamp = now()
      const row = await repository.touchSession(existing.id, {
        status: 'active',
        endedAt: null,
        harnessVersion: body.harnessVersion ?? existing.harnessVersion,
        clientName: body.clientName ?? existing.clientName,
        clientVersion: body.clientVersion ?? existing.clientVersion,
        metadata: protectedMetadata(body.metadata, existing.metadata),
        lastSeenAt: timestamp,
        updatedAt: timestamp,
      })
      return {
        data: { session: serializeHarnessSession(row), created: false },
        error: null,
      }
    }
  }
  if (body.parentSessionId) {
    const parent = await repository.retrieveSession(
      tenantId,
      body.parentSessionId
    )
    if (!parent)
      return {
        data: null,
        error: getError('projects/invalid-request', {
          description:
            'The parent harness session does not exist in this tenant.',
        }),
      }
  }
  const timestamp = now()
  const row = await repository.createSession({
    id: generateId('harnessSession'),
    tenantId,
    projectId: body.projectId ?? null,
    repositoryId: body.repositoryId ?? null,
    userId: body.userId ?? null,
    harnessKey: body.harnessKey ?? null,
    harnessVersion: body.harnessVersion ?? null,
    clientName: body.clientName ?? null,
    clientVersion: body.clientVersion ?? null,
    externalSessionId: body.externalSessionId ?? null,
    sourceRef: body.sourceRef ?? null,
    parentSessionId: body.parentSessionId ?? null,
    status: 'active',
    startedAt: nullableToDbUnixSeconds(body.startedAt) ?? timestamp,
    lastSeenAt: timestamp,
    metadata: protectedMetadata(body.metadata),
    createdAt: timestamp,
    updatedAt: timestamp,
  })
  return {
    data: { session: serializeHarnessSession(row), created: true },
    error: null,
  }
}

/**
 * Tenant-scoped session read for admission gates, including the lease
 * metadata the serialized session omits. Cross-module callers read
 * through this instead of reaching into the module's repository.
 */
export async function retrieveSessionRow(
  tenantId: string,
  sessionId: string
): Promise<HarnessSessionRow | null> {
  return repository.retrieveSession(tenantId, sessionId)
}

export async function retrieveSession(
  organizationId: string,
  sessionId: string
): Promise<ServiceResult<SerializedHarnessSession>> {
  const tenantResolution = await resolveEnabledTenant(organizationId)
  if (tenantResolution.error !== null)
    return { data: null, error: tenantResolution.error }
  const tenantId = tenantResolution.data.id
  const row = await repository.retrieveSession(tenantId, sessionId)
  if (!row)
    return {
      data: null,
      error: getError('projects/harness-session-not-found'),
    }
  return { data: serializeHarnessSession(row), error: null }
}

export async function completeSession(
  organizationId: string,
  sessionId: string
): Promise<ServiceResult<SerializedHarnessSession>> {
  const tenantResolution = await resolveEnabledTenant(organizationId)
  if (tenantResolution.error !== null)
    return { data: null, error: tenantResolution.error }
  const tenantId = tenantResolution.data.id
  const existing = await repository.retrieveSession(tenantId, sessionId)
  if (!existing)
    return {
      data: null,
      error: getError('projects/harness-session-not-found'),
    }
  if (existing.status === 'completed')
    return { data: serializeHarnessSession(existing), error: null }
  const timestamp = now()
  const row = await repository.touchSession(existing.id, {
    status: 'completed',
    endedAt: timestamp,
    lastSeenAt: timestamp,
    updatedAt: timestamp,
  })
  return { data: serializeHarnessSession(row), error: null }
}

export async function resolveTenantSession(
  tenantId: string,
  sessionId: string | null | undefined,
  projectId?: string
) {
  if (sessionId === null || sessionId === undefined) return null
  const row = await repository.retrieveSession(tenantId, sessionId)
  if (!row) return getError('projects/execution-session-invalid')
  if (projectId && row.projectId && row.projectId !== projectId)
    return getError('projects/invalid-request', {
      description: 'The harness session is linked to a different project.',
    })
  return null
}

export async function recordWorkAdmission(
  organizationId: string,
  sessionId: string,
  issueId: string,
  activity: string
) {
  const session = await retrieveSession(organizationId, sessionId)
  if (session.error) return session
  await repository.recordWorkAdmission(
    session.data.tenantId,
    sessionId,
    issueId,
    activity,
    nowUnixSeconds()
  )
  return session
}
