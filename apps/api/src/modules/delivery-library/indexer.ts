import type { GitShaResolver } from './git-pin.js'
import {
  buildDeliveryGuidancePayloads,
  type PreparedGuidanceDraftPayload,
} from './guidance-source.js'
import { loadDeliveryLibrary } from './loader.js'
import type { LoadedDeliveryLibrary, SyncLibraryResultDto } from './types.js'

import type { GuidanceArtifactInput, GuidanceRevisionInput } from '@876/projects/guidance'

export type IndexerClientResult<T> =
  | { data: T; error: null }
  | { data: null; error: unknown }

export type GuidanceAdminScope = {
  scopeType: 'system' | 'organization' | 'team' | 'project'
  scopeId?: string
}

export type GuidanceAdminArtifactSummary = {
  id: string
  slug: string
  stableRevisionId: string | null
  canaryRevisionId: string | null
  sourceRevision?: string | null
  sourceChecksum?: string | null
}

export type GuidanceAdminRevisionSummary = {
  id: string
  revision: number
  bodyMarkdown?: string
  checksum?: string
}

export type GuidanceAdminClient = {
  retrieve(
    organizationId: string,
    slug: string,
    scope?: GuidanceAdminScope,
  ): Promise<
    IndexerClientResult<{
      artifact: GuidanceAdminArtifactSummary
      revisions: GuidanceAdminRevisionSummary[]
    }>
  >
  create(
    organizationId: string,
    input: GuidanceArtifactInput,
  ): Promise<IndexerClientResult<GuidanceAdminArtifactSummary>>
  draft(
    organizationId: string,
    slug: string,
    input: GuidanceRevisionInput,
    scope?: GuidanceAdminScope,
  ): Promise<
    IndexerClientResult<{
      drift: boolean
      revision: { id: string; revision: number } | null
    }>
  >
  release(
    organizationId: string,
    slug: string,
    input: {
      action: 'publish-canary' | 'promote-stable' | 'rollback' | 'retire'
      revisionId: string | null
      expectedRevisionId: string | null
    },
    scope?: GuidanceAdminScope,
  ): Promise<IndexerClientResult<GuidanceAdminArtifactSummary>>
}

export type DeliveryLibraryIndexerClients = {
  guidanceAdmin?: GuidanceAdminClient
}

export type IndexDeliveryLibraryOptions = {
  organizationId: string
  library?: LoadedDeliveryLibrary
  libraryRoot?: string
  repositoryId?: string
  commitShaPin?: string
  gitShaResolver?: GitShaResolver
  channel?: 'stable' | 'canary'
  dryRun?: boolean
}

function formatErrorMessage(error: unknown): string {
  if (error instanceof Error) {
    return error.message
  }
  if (error && typeof error === 'object') {
    const obj = error as { code?: unknown; message?: unknown }
    const code = typeof obj.code === 'string' ? obj.code : ''
    const message = typeof obj.message === 'string' ? obj.message : JSON.stringify(error)
    return code ? `${code}: ${message}` : message
  }
  return String(error)
}

function isGuidanceNotFoundError(error: unknown): boolean {
  if (!error || typeof error !== 'object') {
    return false
  }
  const obj = error as { code?: unknown; status?: unknown; statusCode?: unknown }
  return (
    obj.code === 'projects/guidance-not-found' ||
    obj.code === 'guidance-not-found' ||
    obj.code === 'not-found' ||
    obj.status === 404 ||
    obj.statusCode === 404
  )
}

async function releaseGuidanceRevision(
  guidanceAdmin: GuidanceAdminClient,
  organizationId: string,
  slug: string,
  revisionId: string,
  currentArtifact: GuidanceAdminArtifactSummary,
  channel: 'stable' | 'canary',
  scope: GuidanceAdminScope,
): Promise<void> {
  let latestArtifact = currentArtifact

  if (latestArtifact.canaryRevisionId !== revisionId) {
    const canaryResult = await guidanceAdmin.release(
      organizationId,
      slug,
      {
        action: 'publish-canary',
        revisionId,
        expectedRevisionId: latestArtifact.canaryRevisionId,
      },
      scope,
    )
    if (canaryResult.error !== null || !canaryResult.data) {
      throw new Error(
        `Failed to publish canary revision for guidance "${slug}": ${formatErrorMessage(canaryResult.error)}`,
      )
    }
    latestArtifact = canaryResult.data
  }

  if (channel === 'stable' && latestArtifact.stableRevisionId !== revisionId) {
    const stableResult = await guidanceAdmin.release(
      organizationId,
      slug,
      {
        action: 'promote-stable',
        revisionId,
        expectedRevisionId: latestArtifact.stableRevisionId,
      },
      scope,
    )
    if (stableResult.error !== null || !stableResult.data) {
      throw new Error(
        `Failed to promote stable revision for guidance "${slug}": ${formatErrorMessage(stableResult.error)}`,
      )
    }
  }
}

function doesRevisionMatchPayload(
  artifact: GuidanceAdminArtifactSummary,
  revision: GuidanceAdminRevisionSummary | undefined,
  payload: PreparedGuidanceDraftPayload,
): boolean {
  if (!revision) {
    return false
  }
  if (typeof revision.bodyMarkdown === 'string') {
    return revision.bodyMarkdown === payload.bodyMarkdown
  }
  return (
    artifact.sourceRevision === payload.sourceRevision &&
    artifact.sourceChecksum === payload.sourceChecksum
  )
}

function buildArtifactInput(
  organizationId: string,
  payload: PreparedGuidanceDraftPayload,
): GuidanceArtifactInput {
  return {
    slug: payload.slug,
    name: payload.name,
    description: payload.description,
    kind: payload.kind,
    ownerType: 'organization',
    ownerId: organizationId,
    scopeType: 'organization',
    scopeId: organizationId,
    organizationId,
    locked: true,
    protected: false,
    sourceMode: 'repository',
    sourceRepositoryId: payload.sourceRepositoryId,
    sourcePath: payload.sourcePath,
    sourceRevision: payload.sourceRevision,
    sourceChecksum: payload.sourceChecksum,
    sourceSyncedAt: Math.floor(Date.now() / 1000),
  }
}

function buildRevisionInput(payload: PreparedGuidanceDraftPayload): GuidanceRevisionInput {
  return {
    bodyMarkdown: payload.bodyMarkdown,
    card: payload.card,
    enforcement: 'recommended',
    applicability: {
      workIntents: payload.workIntents,
      roles: [],
      executionPatterns: [],
      harnesses: [],
      modelDevelopers: [],
      modelFamilies: [],
      models: [],
      recoveryOnly: false,
      paths: [],
      tools: [],
      errorCodes: [],
      projects: [],
      repositories: [],
    },
    changeSummary: payload.changeSummary,
  }
}

async function syncSingleGuidancePayload(
  guidanceAdmin: GuidanceAdminClient,
  organizationId: string,
  payload: PreparedGuidanceDraftPayload,
  channel: 'stable' | 'canary',
  dryRun: boolean,
): Promise<SyncLibraryResultDto['guidance'][number]> {
  const scope: GuidanceAdminScope = { scopeType: 'organization', scopeId: organizationId }
  const existing = await guidanceAdmin.retrieve(organizationId, payload.slug, scope)

  if (existing.error !== null) {
    if (!isGuidanceNotFoundError(existing.error)) {
      throw new Error(
        `Failed to retrieve guidance "${payload.slug}": ${formatErrorMessage(existing.error)}`,
      )
    }
  }

  if (existing.error !== null || !existing.data) {

    if (dryRun) {
      return {
        slug: payload.slug,
        kind: payload.kind,
        guidanceId: null,
        revisionId: null,
        action: 'planned-create',
        commitSha: payload.sourceRevision,
        checksum: payload.sourceChecksum,
      }
    }

    const created = await guidanceAdmin.create(
      organizationId,
      buildArtifactInput(organizationId, payload),
    )
    if (created.error !== null || !created.data) {
      throw new Error(
        `Failed to create guidance "${payload.slug}": ${formatErrorMessage(created.error)}`,
      )
    }

    const drafted = await guidanceAdmin.draft(
      organizationId,
      payload.slug,
      buildRevisionInput(payload),
      scope,
    )
    if (drafted.error !== null || !drafted.data || !drafted.data.revision) {
      throw new Error(
        `Failed to draft initial revision for guidance "${payload.slug}": ${formatErrorMessage(drafted.error)}`,
      )
    }

    await releaseGuidanceRevision(
      guidanceAdmin,
      organizationId,
      payload.slug,
      drafted.data.revision.id,
      created.data,
      channel,
      scope,
    )

    return {
      slug: payload.slug,
      kind: payload.kind,
      guidanceId: created.data.id,
      revisionId: drafted.data.revision.id,
      action: 'created',
      commitSha: payload.sourceRevision,
      checksum: payload.sourceChecksum,
    }
  }

  const { artifact, revisions } = existing.data
  const activeRevisionId =
    channel === 'canary' ? artifact.canaryRevisionId : artifact.stableRevisionId
  const activeRevision = activeRevisionId
    ? revisions.find((rev) => rev.id === activeRevisionId)
    : undefined

  if (doesRevisionMatchPayload(artifact, activeRevision, payload)) {
    return {
      slug: payload.slug,
      kind: payload.kind,
      guidanceId: artifact.id,
      revisionId: activeRevision?.id ?? activeRevisionId ?? null,
      action: 'unchanged',
      commitSha: payload.sourceRevision,
      checksum: payload.sourceChecksum,
    }
  }

  if (dryRun) {
    return {
      slug: payload.slug,
      kind: payload.kind,
      guidanceId: artifact.id,
      revisionId: activeRevisionId,
      action: 'planned-update',
      commitSha: payload.sourceRevision,
      checksum: payload.sourceChecksum,
    }
  }

  const existingMatchingRevision = revisions.find((rev) =>
    doesRevisionMatchPayload(artifact, rev, payload),
  )

  if (existingMatchingRevision) {
    await releaseGuidanceRevision(
      guidanceAdmin,
      organizationId,
      payload.slug,
      existingMatchingRevision.id,
      artifact,
      channel,
      scope,
    )
    return {
      slug: payload.slug,
      kind: payload.kind,
      guidanceId: artifact.id,
      revisionId: existingMatchingRevision.id,
      action: 'updated',
      commitSha: payload.sourceRevision,
      checksum: payload.sourceChecksum,
    }
  }

  const drafted = await guidanceAdmin.draft(
    organizationId,
    payload.slug,
    buildRevisionInput(payload),
    scope,
  )
  if (drafted.error !== null || !drafted.data) {
    throw new Error(
      `Failed to draft updated revision for guidance "${payload.slug}": ${formatErrorMessage(drafted.error)}`,
    )
  }

  const targetRevision = drafted.data.revision ?? revisions[revisions.length - 1]
  if (!targetRevision) {
    return {
      slug: payload.slug,
      kind: payload.kind,
      guidanceId: artifact.id,
      revisionId: activeRevisionId,
      action: 'unchanged',
      commitSha: payload.sourceRevision,
      checksum: payload.sourceChecksum,
    }
  }

  await releaseGuidanceRevision(
    guidanceAdmin,
    organizationId,
    payload.slug,
    targetRevision.id,
    artifact,
    channel,
    scope,
  )

  return {
    slug: payload.slug,
    kind: payload.kind,
    guidanceId: artifact.id,
    revisionId: targetRevision.id,
    action: 'updated',
    commitSha: payload.sourceRevision,
    checksum: payload.sourceChecksum,
  }
}

export async function indexDeliveryLibraryToProjects(
  clients: DeliveryLibraryIndexerClients,
  options: IndexDeliveryLibraryOptions,
): Promise<SyncLibraryResultDto> {
  const channel = options.channel ?? 'stable'
  const dryRun = options.dryRun ?? false
  const library =
    options.library ??
    (await loadDeliveryLibrary({
      libraryRoot: options.libraryRoot,
      repositoryId: options.repositoryId,
      commitShaPin: options.commitShaPin,
      gitShaResolver: options.gitShaResolver,
    }))

  const guidance: SyncLibraryResultDto['guidance'] = []
  const guidanceAdmin = clients.guidanceAdmin
  const guidanceAvailable = Boolean(guidanceAdmin)

  if (guidanceAdmin) {
    const payloads = buildDeliveryGuidancePayloads(library)
    for (const payload of payloads) {
      const entryResult = await syncSingleGuidancePayload(
        guidanceAdmin,
        options.organizationId,
        payload,
        channel,
        dryRun,
      )
      guidance.push(entryResult)
    }
  }

  return {
    object: 'delivery-library-sync',
    organizationId: options.organizationId,
    repositoryId: library.repositoryId,
    headCommitSha: library.headCommitSha,
    channel,
    dryRun,
    guidanceAvailable,
    guidance,
    counts: {
      guidanceCreated: guidance.filter((g) => g.action === 'created').length,
      guidanceUpdated: guidance.filter((g) => g.action === 'updated').length,
      guidanceUnchanged: guidance.filter((g) => g.action === 'unchanged').length,
    },
  }
}
