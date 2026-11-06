import { createHash } from 'node:crypto'
import {
  buildArtifactContentSecurityPolicy,
  PLAN_ARTIFACT_MAX_SOURCE_BYTES,
  PLAN_ARTIFACT_SOURCE_CONTENT_TYPE,
  planArtifactCreateSchema,
  planArtifactResolveSchema,
  planArtifactUploadOpenSchema,
  planArtifactVersionCreateSchema,
  type PlanArtifact,
  type PlanArtifactResolve,
  type PlanArtifactVersion,
} from '@876/projects/contracts'
import type { RichDoc } from '@876/projects/richdoc'
import { getError, type ProjectsError } from '../../http/errors.js'
import type { ServiceResult } from '../../http/result.js'
import { nowUnixSeconds, toDbUnixSeconds } from '../../platform/timestamps.js'
import { StreamLimitExceededError } from '../../platform/read-bounded-stream.js'
import * as tenants from '../tenants/index.js'
import * as projects from '../projects/index.js'
import { validateExecutionAuthor } from '../collaboration/index.js'
import * as repository from './plan-artifacts.repository.js'
import {
  serializeArtifact,
  serializeVersion,
} from './plan-artifacts.serializers.js'
import {
  createArtifactStorage,
  PLAN_ARTIFACT_SOURCE_APP_ID,
  type ArtifactStorage,
} from './plan-artifacts.storage.js'

function timestamp() {
  return toDbUnixSeconds(nowUnixSeconds())
}

async function scope(organizationId: string, projectRef: string) {
  const tenant = await tenants.resolveTenant(organizationId)
  if (!tenant)
    return { data: null, error: getError('projects/tenant-not-found') }
  const project = await projects.resolveProject(tenant.id, projectRef)
  if (!project)
    return { data: null, error: getError('projects/project-not-found') }
  return { data: { tenantId: tenant.id, projectId: project.id }, error: null }
}

async function liveArtifact(
  tenantId: string,
  projectId: string,
  artifactRef: string
) {
  const row = await repository.findArtifact(tenantId, projectId, artifactRef)
  if (!row || row.status === 'deleted') return null
  return row
}

function staleVersionError(expected: number | undefined, current: number) {
  return getError('projects/artifact-stale-version', {
    param: 'expectedVersion',
    description:
      expected === undefined
        ? `Send expectedVersion with the current version ${current}.`
        : `Expected version ${expected} but the current version is ${current}.`,
    details: { expectedVersion: expected ?? null, currentVersion: current },
  })
}

export async function create(
  organizationId: string,
  projectRef: string,
  body: unknown
): Promise<ServiceResult<PlanArtifact>> {
  const input = planArtifactCreateSchema.parse(body)
  const resolved = await scope(organizationId, projectRef)
  if (!resolved.data) return { data: null, error: resolved.error }
  const authorError = await validateExecutionAuthor(
    organizationId,
    resolved.data.projectId,
    null,
    input.authorExecutionId
  )
  if (authorError) return { data: null, error: authorError }
  const row = await repository.createArtifact({
    tenantId: resolved.data.tenantId,
    projectId: resolved.data.projectId,
    title: input.title,
    description: input.description,
    authorUserId: input.authorUserId ?? null,
    authorExecutionId: input.authorExecutionId ?? null,
    now: timestamp(),
  })
  return {
    data: serializeArtifact(row, organizationId),
    error: null,
  }
}

export async function list(
  organizationId: string,
  projectRef: string,
  query: { limit: number; startingAfter?: string }
): Promise<ServiceResult<{ rows: PlanArtifact[]; hasMore: boolean }>> {
  const resolved = await scope(organizationId, projectRef)
  if (!resolved.data) return { data: null, error: resolved.error }
  const rows = await repository.listArtifacts(
    resolved.data.tenantId,
    resolved.data.projectId,
    query
  )
  const page = rows.slice(0, query.limit)
  return {
    data: {
      rows: page.map((row) => serializeArtifact(row, organizationId)),
      hasMore: rows.length > page.length,
    },
    error: null,
  }
}

export async function openUpload(
  organizationId: string,
  projectRef: string,
  artifactRef: string,
  body: unknown,
  actorUserId: string | null,
  storage: ArtifactStorage = createArtifactStorage()
): Promise<
  ServiceResult<{
    sessionId: string
    fileId: string
    uploadUrl: string
    uploadBody: 'raw' | 'multipart'
    method: string
    headers: Record<string, string>
    expiresAt: number
  }>
> {
  const input = planArtifactUploadOpenSchema.parse(body)
  const resolved = await scope(organizationId, projectRef)
  if (!resolved.data) return { data: null, error: resolved.error }
  const artifact = await liveArtifact(
    resolved.data.tenantId,
    resolved.data.projectId,
    artifactRef
  )
  if (!artifact || artifact.status !== 'active')
    return { data: null, error: getError('projects/artifact-not-found') }
  const session = await storage.openUpload({
    organizationId,
    actorUserId,
    fileName: input.fileName,
    contentType: input.contentType,
    sizeBytes: input.sizeBytes,
  })
  if (session.error !== null)
    return { data: null, error: getError('projects/artifact-upload-failed') }
  return { data: session.data, error: null }
}

export async function createVersion(
  organizationId: string,
  projectRef: string,
  artifactRef: string,
  body: unknown,
  storage: ArtifactStorage = createArtifactStorage()
): Promise<ServiceResult<PlanArtifactVersion>> {
  const input = planArtifactVersionCreateSchema.parse(body)
  const resolved = await scope(organizationId, projectRef)
  if (!resolved.data) return { data: null, error: resolved.error }
  const authorError = await validateExecutionAuthor(
    organizationId,
    resolved.data.projectId,
    null,
    input.authorExecutionId
  )
  if (authorError) return { data: null, error: authorError }
  const artifact = await liveArtifact(
    resolved.data.tenantId,
    resolved.data.projectId,
    artifactRef
  )
  if (!artifact || artifact.status !== 'active')
    return { data: null, error: getError('projects/artifact-not-found') }

  const completed = await storage.completeUpload(input.uploadSessionId)
  if (completed.error !== null)
    return { data: null, error: getError('projects/artifact-upload-failed') }
  const file = completed.data
  // A caller-supplied session may belong to another owner or upload policy.
  // Never publish or delete bytes until their ownership/classification agrees.
  if (
    file.ownerId !== organizationId ||
    file.ownerType !== 'organization' ||
    file.sourceAppId !== PLAN_ARTIFACT_SOURCE_APP_ID ||
    file.purpose !== 'projects_plan_artifact' ||
    file.category !== 'attachment' ||
    file.audience !== 'app'
  )
    return { data: null, error: getError('projects/artifact-upload-failed') }
  const verified =
    file.status === 'ready' &&
    file.contentType === PLAN_ARTIFACT_SOURCE_CONTENT_TYPE &&
    file.sizeBytes <= PLAN_ARTIFACT_MAX_SOURCE_BYTES
  if (!verified) {
    await storage.deleteFile(file.id, input.authorUserId ?? null)
    return {
      data: null,
      error: getError(
        file.sizeBytes > PLAN_ARTIFACT_MAX_SOURCE_BYTES
          ? 'projects/artifact-source-too-large'
          : 'projects/artifact-upload-failed'
      ),
    }
  }

  const read = await storage.createReadUrl(file.id, input.authorUserId ?? null)
  if (read.error !== null)
    return { data: null, error: getError('projects/artifact-upload-failed') }
  let bytes: Buffer
  try {
    bytes = await storage.fetchBytes(read.data.url)
  } catch (error) {
    if (!(error instanceof StreamLimitExceededError)) throw error
    return { data: null, error: getError('projects/artifact-source-too-large') }
  }
  if (bytes.byteLength > PLAN_ARTIFACT_MAX_SOURCE_BYTES) {
    await storage.deleteFile(file.id, input.authorUserId ?? null)
    return {
      data: null,
      error: getError('projects/artifact-source-too-large'),
    }
  }
  const contentHash = createHash('sha256').update(bytes).digest('hex')

  const appended = await repository.appendVersion(artifact.id, {
    tenantId: resolved.data.tenantId,
    contentHash,
    byteSize: bytes.byteLength,
    fileId: file.id,
    fallbackText: input.fallbackText,
    searchableSummary: input.searchableSummary,
    authorUserId: input.authorUserId ?? null,
    authorExecutionId: input.authorExecutionId ?? null,
    now: timestamp(),
    expectedVersion: input.expectedVersion,
  })
  if (!appended.ok)
    return {
      data: null,
      error: staleVersionError(input.expectedVersion, appended.currentVersion),
    }
  const row = await repository.findVersion(artifact.id, appended.version)
  if (!row) return { data: null, error: getError('projects/internal-error') }
  return { data: serializeVersion(row), error: null }
}

export async function retrieve(
  organizationId: string,
  projectRef: string,
  artifactRef: string
): Promise<
  ServiceResult<{ artifact: PlanArtifact; versions: PlanArtifactVersion[] }>
> {
  const resolved = await scope(organizationId, projectRef)
  if (!resolved.data) return { data: null, error: resolved.error }
  const artifact = await liveArtifact(
    resolved.data.tenantId,
    resolved.data.projectId,
    artifactRef
  )
  if (!artifact)
    return { data: null, error: getError('projects/artifact-not-found') }
  const versions = await repository.listVersions(artifact.id)
  return {
    data: {
      artifact: serializeArtifact(artifact, organizationId),
      versions: versions.map(serializeVersion),
    },
    error: null,
  }
}

/**
 * Validates interactive-html pins in a RichDoc before it is stored as a
 * revision. Every pin must name an artifact in the same tenant/project with
 * an existing immutable version. Revoked artifacts stay attachable (their
 * stored fallback renders); unknown, deleted, or cross-scope artifacts and
 * unknown versions are rejected as stale attaches, never repointed.
 */
export async function validatePins(
  tenantId: string,
  projectId: string,
  doc: RichDoc
): Promise<ProjectsError | null> {
  for (const block of doc.blocks) {
    if (block.type !== 'interactive-html') continue
    const { artifactId, artifactVersion } = block.data
    const row = await repository.findArtifact(tenantId, projectId, artifactId)
    if (!row || row.status === 'deleted')
      return getError('projects/artifact-not-found', {
        param: 'content',
        description: `Block "${block.id}" pins an artifact that does not exist in this project.`,
        details: { blockId: block.id, artifactId },
      })
    const pinned = await repository.findVersion(row.id, artifactVersion)
    if (!pinned)
      return getError('projects/artifact-version-not-found', {
        param: 'content',
        description: `Block "${block.id}" pins artifact version ${artifactVersion}, which does not exist.`,
        details: {
          blockId: block.id,
          artifactId,
          artifactVersion,
        },
      })
  }
  return null
}

/**
 * Resolves a pinned (artifactId, version) for renderers. Revoked and deleted
 * artifacts stay addressable with their stored fallback; the pin is reported,
 * never repointed at a newer version.
 */
export async function resolve(
  organizationId: string,
  projectRef: string,
  artifactRef: string,
  version: number
): Promise<ServiceResult<PlanArtifactResolve>> {
  const resolved = await scope(organizationId, projectRef)
  if (!resolved.data) return { data: null, error: resolved.error }
  const row = await repository.findArtifact(
    resolved.data.tenantId,
    resolved.data.projectId,
    artifactRef
  )
  if (!row)
    return { data: null, error: getError('projects/artifact-not-found') }
  const pinned = await repository.findVersion(row.id, version)
  if (!pinned)
    return {
      data: null,
      error: getError('projects/artifact-version-not-found'),
    }
  return {
    data: planArtifactResolveSchema.parse({
      object: 'projects.plan-artifact-resolution',
      artifactId: row.id,
      version: pinned.version,
      status: row.status,
      available: row.status === 'active',
      title: row.title,
      description: row.description,
      fallbackText: pinned.fallbackText,
      contentHash: row.status === 'active' ? pinned.contentHash : null,
    }),
    error: null,
  }
}

export async function revoke(
  organizationId: string,
  projectRef: string,
  artifactRef: string
): Promise<ServiceResult<PlanArtifact>> {
  const resolved = await scope(organizationId, projectRef)
  if (!resolved.data) return { data: null, error: resolved.error }
  const artifact = await liveArtifact(
    resolved.data.tenantId,
    resolved.data.projectId,
    artifactRef
  )
  if (!artifact)
    return { data: null, error: getError('projects/artifact-not-found') }
  if (artifact.status === 'revoked')
    return { data: serializeArtifact(artifact, organizationId), error: null }
  const row = await repository.updateArtifactStatus(
    artifact.id,
    'revoked',
    timestamp()
  )
  return { data: serializeArtifact(row, organizationId), error: null }
}

export async function destroy(
  organizationId: string,
  projectRef: string,
  artifactRef: string,
  storage: ArtifactStorage = createArtifactStorage()
): Promise<ServiceResult<PlanArtifact>> {
  const resolved = await scope(organizationId, projectRef)
  if (!resolved.data) return { data: null, error: resolved.error }
  const artifact = await liveArtifact(
    resolved.data.tenantId,
    resolved.data.projectId,
    artifactRef
  )
  if (!artifact)
    return { data: null, error: getError('projects/artifact-not-found') }
  const versions = await repository.listVersions(artifact.id)
  for (const version of versions) {
    const removed = await storage.deleteFile(version.fileId, null)
    if (removed.error !== null)
      console.error('projects.plan_artifact.storage_delete_failed')
  }
  const row = await repository.updateArtifactStatus(
    artifact.id,
    'deleted',
    timestamp()
  )
  return { data: serializeArtifact(row, organizationId), error: null }
}

export type ArtifactContent = {
  bytes: Buffer
  byteSize: number
  contentHash: string
  contentSecurityPolicy: string
}

export function artifactFrameAncestors(): string | undefined {
  const configured = process.env.PROJECTS_ARTIFACT_FRAME_ANCESTORS?.trim()
  return configured ? configured : undefined
}

/**
 * Reads exact version bytes for the embed endpoint. The fetched bytes are
 * re-hashed against the stored pin; a mismatch is served as an internal
 * error, never as artifact content.
 */
export async function readContent(
  organizationId: string,
  projectRef: string,
  artifactRef: string,
  version: number,
  actorUserId: string | null,
  storage: ArtifactStorage = createArtifactStorage()
): Promise<ServiceResult<ArtifactContent>> {
  const resolved = await scope(organizationId, projectRef)
  if (!resolved.data) return { data: null, error: resolved.error }
  const artifact = await repository.findArtifact(
    resolved.data.tenantId,
    resolved.data.projectId,
    artifactRef
  )
  if (!artifact || artifact.status === 'deleted')
    return { data: null, error: getError('projects/artifact-not-found') }
  if (artifact.status !== 'active')
    return { data: null, error: getError('projects/artifact-revoked') }
  const pinned = await repository.findVersion(artifact.id, version)
  if (!pinned)
    return {
      data: null,
      error: getError('projects/artifact-version-not-found'),
    }
  const read = await storage.createReadUrl(pinned.fileId, actorUserId)
  if (read.error !== null)
    return {
      data: null,
      error: getError('projects/artifact-version-not-found'),
    }
  let bytes: Buffer
  try {
    bytes = await storage.fetchBytes(read.data.url)
  } catch (error) {
    if (!(error instanceof StreamLimitExceededError)) throw error
    return { data: null, error: getError('projects/artifact-source-too-large') }
  }
  if (bytes.byteLength > PLAN_ARTIFACT_MAX_SOURCE_BYTES)
    return {
      data: null,
      error: getError('projects/artifact-source-too-large'),
    }
  const contentHash = createHash('sha256').update(bytes).digest('hex')
  if (contentHash !== pinned.contentHash)
    return { data: null, error: getError('projects/internal-error') }
  return {
    data: {
      bytes,
      byteSize: bytes.byteLength,
      contentHash,
      contentSecurityPolicy: buildArtifactContentSecurityPolicy({
        frameAncestors: artifactFrameAncestors(),
      }),
    },
    error: null,
  }
}
