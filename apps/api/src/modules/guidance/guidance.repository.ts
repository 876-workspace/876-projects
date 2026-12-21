import { generateId } from '../../platform/ids.js'
import { prisma } from '../../db/index.js'
import type { Prisma } from '../../db/generated/prisma/client.js'
import { briefSnapshotSchema, type BriefSnapshot } from '@876/projects'
import {
  computeGuidanceStats,
  guidanceArtifactSchema,
  guidanceRevisionSchema,
  guidanceScopeKey,
  type GuidanceArtifact,
  type GuidanceArtifactInput,
  type GuidanceEntry,
  type GuidanceRevisionInput,
} from '@876/projects/guidance'
import {
  guidanceBodyDigest,
  guidanceRevisionFingerprint,
} from '@876/projects/guidance/digest'
import { normalizeRemoteUrl } from './guidance.remote-url.js'

/** Who performed a guidance write: the calling service and, when verified, the human operator. */
export type GuidanceActor = {
  actorId: string
  serviceAppId?: string | null
  operatorId?: string | null
  operatorName?: string | null
}
export const serviceActor = (actorId: string): GuidanceActor => ({
  actorId,
  serviceAppId: actorId,
})
const auditActor = (actor: GuidanceActor) => ({
  actorId: actor.actorId,
  serviceAppId: actor.serviceAppId ?? actor.actorId,
  operatorId: actor.operatorId ?? null,
  operatorName: actor.operatorName ?? null,
})

/** Publication scope of an artifact: platform guidance counts as `system`. */
const versionKey = (organizationId: string | null) =>
  organizationId === null ? 'system' : `organization:${organizationId}`

type Tx = Parameters<Parameters<typeof prisma.$transaction>[0]>[0]
async function bumpVersion(tx: Tx, organizationId: string | null, at: bigint) {
  await tx.guidanceVersion.upsert({
    where: { scopeKey: versionKey(organizationId) },
    create: { scopeKey: versionKey(organizationId), version: 1, updatedAt: at },
    update: { version: { increment: 1 }, updatedAt: at },
  })
}

/** Advance the organization's guidance version (preference writes reuse the signal). */
export async function bumpGuidanceVersion(organizationId: string) {
  const at = BigInt(Math.floor(Date.now() / 1000))
  await prisma.$transaction((tx) => bumpVersion(tx, organizationId, at))
}

/** Published-version signal: platform plus organization counters; it only increases. */
export async function publishedVersion(organizationId: string) {
  const rows = await prisma.guidanceVersion.findMany({
    where: {
      scopeKey: { in: [versionKey(null), versionKey(organizationId)] },
    },
  })
  return rows.reduce((sum, row) => sum + row.version, 0)
}

function artifact(
  row: Awaited<ReturnType<typeof prisma.guidanceArtifact.findFirstOrThrow>>
) {
  return guidanceArtifactSchema.parse({
    ...row,
    sourceSyncedAt:
      row.sourceSyncedAt === null ? null : Number(row.sourceSyncedAt),
    createdAt: Number(row.createdAt),
    updatedAt: Number(row.updatedAt),
  })
}
function revision(
  row: Awaited<ReturnType<typeof prisma.guidanceRevision.findFirstOrThrow>>,
  options: { published?: boolean } = {}
) {
  return guidanceRevisionSchema.parse({
    ...row,
    createdAt: Number(row.createdAt),
    ...(options.published
      ? { stats: computeGuidanceStats(row.bodyMarkdown) }
      : {}),
  })
}

// Rows without an organization are platform guidance, visible to every tenant.
const visibleWhere = (organizationId: string) => ({
  OR: [{ organizationId: null }, { organizationId }],
})

export async function list(organizationId: string) {
  return (
    await prisma.guidanceArtifact.findMany({
      where: visibleWhere(organizationId),
      orderBy: [{ slug: 'asc' }, { scopeKey: 'asc' }],
    })
  ).map(artifact)
}
export async function retrieveById(organizationId: string, guidanceId: string) {
  const row = await prisma.guidanceArtifact.findFirst({
    where: { id: guidanceId, ...visibleWhere(organizationId) },
  })
  return row ? artifact(row) : null
}
export async function candidates(organizationId: string, slug: string) {
  return (
    await prisma.guidanceArtifact.findMany({
      where: { slug, ...visibleWhere(organizationId) },
    })
  ).map(artifact)
}
export async function retrieveExact(
  organizationId: string,
  slug: string,
  scopeType: GuidanceArtifact['scopeType'],
  scopeId: string | null
) {
  const row = await prisma.guidanceArtifact.findFirst({
    where: {
      slug,
      scopeKey: guidanceScopeKey(scopeType, scopeId),
      // A system-scope address never reaches organization guidance with the same slug.
      ...(scopeType === 'system'
        ? { organizationId: null }
        : visibleWhere(organizationId)),
    },
  })
  return row ? artifact(row) : null
}
export async function retrievePlatform(
  slug: string,
  scopeType: GuidanceArtifact['scopeType'],
  scopeId: string | null
) {
  const row = await prisma.guidanceArtifact.findFirst({
    where: {
      slug,
      scopeKey: guidanceScopeKey(scopeType, scopeId),
      organizationId: null,
    },
  })
  return row ? artifact(row) : null
}
export async function leadTeamId(tenantId: string, projectId: string) {
  const row = await prisma.projectTeam.findFirst({
    where: { tenantId, projectId, role: 'lead' },
    select: { teamId: true },
  })
  return row?.teamId ?? null
}
export async function issueTeamId(tenantId: string, issueRef: string) {
  const row = await prisma.issue.findFirst({
    where: { tenantId, OR: [{ id: issueRef }, { identifier: issueRef }] },
    select: { teamId: true },
  })
  return row?.teamId ?? null
}
export async function projectBelongsToTenant(
  tenantId: string,
  projectId: string
) {
  return (
    (await prisma.project.findFirst({
      where: { tenantId, id: projectId },
      select: { id: true },
    })) !== null
  )
}
/** Resolve a project ID or case-insensitive project key within the tenant. */
export async function resolveProjectId(
  tenantId: string,
  projectRef: string
): Promise<string | null> {
  const normalized = projectRef.trim()
  if (!normalized) return null
  const row = await prisma.project.findFirst({
    where: {
      tenantId,
      OR: [{ id: normalized }, { key: normalized.toUpperCase() }],
    },
    select: { id: true },
  })
  return row?.id ?? null
}
export async function teamBelongsToTenant(tenantId: string, teamId: string) {
  return (
    (await prisma.team.findFirst({
      where: { tenantId, id: teamId },
      select: { id: true },
    })) !== null
  )
}
export async function revisions(guidanceId: string) {
  const [rows, art, publishedAudits] = await Promise.all([
    prisma.guidanceRevision.findMany({
      where: { guidanceId },
      orderBy: { revision: 'desc' },
      take: 100,
    }),
    prisma.guidanceArtifact.findUnique({
      where: { id: guidanceId },
      select: { stableRevisionId: true, canaryRevisionId: true },
    }),
    prisma.guidanceAudit.findMany({
      where: {
        guidanceId,
        action: { in: ['publish-canary', 'promote-stable', 'rollback'] },
        revisionId: { not: null },
      },
      select: { revisionId: true },
    }),
  ])
  const publishedIds = new Set<string>(
    [
      art?.stableRevisionId,
      art?.canaryRevisionId,
      ...publishedAudits.map((a) => a.revisionId),
    ].filter((id): id is string => Boolean(id))
  )
  return rows.map((row) =>
    revision(row, { published: publishedIds.has(row.id) })
  )
}
export async function retrieveRevision(
  guidanceId: string,
  lookup: { id: string } | { revision: number }
) {
  const row = await prisma.guidanceRevision.findFirst({
    where: { guidanceId, ...lookup },
  })
  if (!row) return null
  const published = await wasPublished(guidanceId, row.id)
  return revision(row, { published })
}
export async function retrieveRevisionById(
  organizationId: string,
  revisionId: string
) {
  const rev = await prisma.guidanceRevision.findUnique({
    where: { id: revisionId },
  })
  if (!rev) return null
  const art = await prisma.guidanceArtifact.findFirst({
    where: {
      id: rev.guidanceId,
      ...visibleWhere(organizationId),
    },
  })
  if (!art) return null
  const published = await wasPublished(art.id, rev.id)
  return {
    artifact: artifact(art),
    revision: revision(rev, { published }),
  }
}
export async function wasPublished(guidanceId: string, revisionId: string) {
  return (
    (await prisma.guidanceAudit.count({
      where: {
        guidanceId,
        revisionId,
        action: { in: ['publish-canary', 'promote-stable', 'rollback'] },
      },
    })) > 0
  )
}
/**
 * Parsed published entries per channel and organization, valid for one
 * published-version signal. Building them parses every artifact and revision
 * body and computes stats, which dominated guidance/resolve CPU.
 */
const publishedCache = new Map<
  string,
  { version: number; entries: GuidanceEntry[] }
>()
const PUBLISHED_CACHE_MAX = 200

export async function published(
  channel: 'stable' | 'canary',
  organizationId: string
): Promise<GuidanceEntry[]> {
  const version = await publishedVersion(organizationId)
  const cacheKey = `${channel}:${organizationId}`
  const cached = publishedCache.get(cacheKey)
  if (cached && cached.version === version) return cached.entries
  const entries = await loadPublished(channel, organizationId)
  if (publishedCache.size >= PUBLISHED_CACHE_MAX)
    publishedCache.delete(publishedCache.keys().next().value as string)
  publishedCache.set(cacheKey, { version, entries })
  return entries
}

/** Drops cached published entries (tests). */
export function clearPublishedCache() {
  publishedCache.clear()
}

async function loadPublished(
  channel: 'stable' | 'canary',
  organizationId: string
) {
  const artifacts = await list(organizationId)
  const ids = artifacts.flatMap((a) => {
    const id =
      channel === 'canary'
        ? (a.canaryRevisionId ?? a.stableRevisionId)
        : a.stableRevisionId
    return a.status === 'published' && id ? [id] : []
  })
  const rows = await prisma.guidanceRevision.findMany({
    where: { id: { in: ids } },
  })
  const byId = new Map(
    rows.map((row) => [row.id, revision(row, { published: true })])
  )
  return artifacts.flatMap((a) => {
    const id =
      channel === 'canary'
        ? (a.canaryRevisionId ?? a.stableRevisionId)
        : a.stableRevisionId
    const r = id ? byId.get(id) : undefined
    return r ? [{ artifact: a, revision: r }] : []
  })
}

export async function create(
  input: GuidanceArtifactInput,
  actor: GuidanceActor
) {
  const at = BigInt(Math.floor(Date.now() / 1000))
  return prisma.$transaction(async (tx) => {
    const row = await tx.guidanceArtifact.create({
      data: {
        ...input,
        id: generateId('guidanceArtifact'),
        scopeKey: guidanceScopeKey(input.scopeType, input.scopeId),
        sourceSyncedAt:
          input.sourceSyncedAt === null ? null : BigInt(input.sourceSyncedAt),
        managedBy: actor.actorId === 'system-seed' ? 'seed' : 'console',
        createdAt: at,
        updatedAt: at,
      },
    })
    await tx.guidanceAudit.create({
      data: {
        id: generateId('guidanceAudit'),
        guidanceId: row.id,
        action: 'created',
        ...auditActor(actor),
        createdAt: at,
      },
    })
    return artifact(row)
  })
}

export async function draft(
  guidanceId: string,
  input: GuidanceRevisionInput,
  actor: GuidanceActor,
  source: 'seed' | 'console' | 'api'
) {
  const at = BigInt(Math.floor(Date.now() / 1000))
  return prisma.$transaction(async (tx) => {
    // Serializes numbering and protects a concurrent channel or ownership transition.
    await tx.$queryRaw`SELECT id FROM guidance_artifacts WHERE id = ${guidanceId} FOR UPDATE`
    const a = await tx.guidanceArtifact.findUniqueOrThrow({
      where: { id: guidanceId },
    })
    if (source === 'seed' && a.managedBy === 'console')
      return { drift: true as const, revision: null }
    const previous = await tx.guidanceRevision.findFirst({
      where: { guidanceId },
      orderBy: { revision: 'desc' },
    })
    if (
      source === 'seed' &&
      previous &&
      guidanceRevisionFingerprint(revision(previous)) ===
        guidanceRevisionFingerprint(input)
    )
      return { drift: false as const, revision: revision(previous) }
    const row = await tx.guidanceRevision.create({
      data: {
        ...input,
        id: generateId('guidanceRevision'),
        guidanceId,
        revision: (previous?.revision ?? 0) + 1,
        checksum: guidanceBodyDigest(input.bodyMarkdown),
        source,
        createdByUserId:
          source === 'seed' ? null : (actor.operatorId ?? actor.actorId),
        createdAt: at,
      },
    })
    await tx.guidanceArtifact.update({
      where: { id: guidanceId },
      data: {
        updatedAt: at,
        ...(source !== 'seed' ? { managedBy: 'console' } : {}),
      },
    })
    await tx.guidanceAudit.create({
      data: {
        id: generateId('guidanceAudit'),
        guidanceId,
        revisionId: row.id,
        action: 'drafted',
        ...auditActor(actor),
        createdAt: at,
      },
    })
    return { drift: false as const, revision: revision(row) }
  })
}

export async function release(
  guidanceId: string,
  revisionId: string | null,
  action: 'publish-canary' | 'promote-stable' | 'rollback' | 'retire',
  actor: GuidanceActor,
  expectedRevisionId: string | null
) {
  return prisma.$transaction(async (tx) => {
    await tx.$queryRaw`SELECT id FROM guidance_artifacts WHERE id = ${guidanceId} FOR UPDATE`
    const a = await tx.guidanceArtifact.findUniqueOrThrow({
      where: { id: guidanceId },
    })
    const current =
      action === 'publish-canary' ? a.canaryRevisionId : a.stableRevisionId
    // No-op requests change nothing: retiring an already retired artifact, or asking for
    // the revision that is already live while expecting exactly that. They succeed without a
    // second version bump or audit entry. A stale expectation (including a retry that still
    // carries the pre-write pointer) conflicts instead of masquerading as success.
    const applied =
      action === 'retire'
        ? a.status === 'retired'
        : revisionId !== null &&
          current === revisionId &&
          expectedRevisionId === revisionId &&
          a.status === 'published'
    if (applied) return { artifact: artifact(a), replayed: true as const }
    if (current !== expectedRevisionId) return { error: 'conflict' as const }
    if (action === 'retire' && a.protected)
      return { error: 'protected' as const }
    if (action !== 'retire') {
      const r = await tx.guidanceRevision.findFirst({
        where: { id: revisionId ?? '', guidanceId },
      })
      if (!r) return { error: 'revision-not-found' as const }
      if (action === 'promote-stable' && a.canaryRevisionId !== r.id)
        return { error: 'canary-required' as const }
      if (action === 'rollback') {
        const prior = await tx.guidanceAudit.findFirst({
          where: {
            guidanceId,
            revisionId: r.id,
            action: { in: ['promote-stable', 'rollback'] },
          },
        })
        if (!prior) return { error: 'not-released' as const }
      }
    }
    const at = BigInt(Math.floor(Date.now() / 1000))
    const row = await tx.guidanceArtifact.update({
      where: { id: guidanceId },
      data: {
        updatedAt: at,
        status: action === 'retire' ? 'retired' : 'published',
        ...(action === 'publish-canary'
          ? { canaryRevisionId: revisionId }
          : action === 'retire'
            ? {}
            : { stableRevisionId: revisionId }),
      },
    })
    await tx.guidanceAudit.create({
      data: {
        id: generateId('guidanceAudit'),
        guidanceId,
        revisionId,
        action,
        ...auditActor(actor),
        createdAt: at,
      },
    })
    await bumpVersion(tx, row.organizationId, at)
    return { artifact: artifact(row), replayed: false as const }
  })
}
export async function audit(guidanceId: string) {
  return (
    await prisma.guidanceAudit.findMany({
      where: { guidanceId },
      orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
      take: 100,
    })
  ).map((row) => ({ ...row, createdAt: Number(row.createdAt) }))
}

export async function recordExposure(
  executionId: string,
  revisionIds: string[],
  boundary: string,
  harnessKey?: string
) {
  await prisma.guidanceExposure.createMany({
    data: revisionIds.map((revisionId) => ({
      id: generateId('guidanceExposure'),
      executionId,
      revisionId,
      event: 'resolved',
      boundary,
      harnessKey,
      createdAt: BigInt(Math.floor(Date.now() / 1000)),
    })),
    skipDuplicates: true,
  })
}

export async function claimDelivery(executionId: string, cardDigest: string) {
  const count = await prisma.$executeRaw`
    INSERT INTO guidance_delivery_claims (execution_id, card_digest, created_at)
    VALUES (${executionId}, ${cardDigest}, ${BigInt(Math.floor(Date.now() / 1000))})
    ON CONFLICT (execution_id, card_digest) DO NOTHING
  `
  return count === 1
}

/** Durable, cross-process association of ungrouped issues created in a session. */
export async function recordSessionIssue(sessionId: string, issueId: string) {
  await prisma.$executeRaw`
    INSERT INTO guidance_session_issues (session_id, issue_id, created_at)
    VALUES (${sessionId}, ${issueId}, ${BigInt(Math.floor(Date.now() / 1000))})
    ON CONFLICT (session_id, issue_id) DO NOTHING
  `
  const rows = await prisma.$queryRaw<{ count: bigint }[]>`
    SELECT COUNT(*) AS count FROM guidance_session_issues WHERE session_id = ${sessionId}
  `
  return Number(rows[0]?.count ?? 0)
}

/** Project of a Run, for scoping project preferences during resolve. */
export async function runProjectId(tenantId: string, runId: string) {
  const run = await prisma.run.findFirst({
    where: { id: runId, tenantId },
    select: { projectId: true },
  })
  return run?.projectId
}

export async function updateSource(
  id: string,
  data: {
    sourceRevision?: string | null
    sourceChecksum?: string | null
    sourceSyncedAt?: number | bigint | null
    sourceRepositoryId?: string | null
    sourcePath?: string | null
  }
) {
  const at = BigInt(Math.floor(Date.now() / 1000))
  return prisma.guidanceArtifact.update({
    where: { id },
    data: {
      ...data,
      sourceSyncedAt:
        data.sourceSyncedAt !== undefined
          ? data.sourceSyncedAt === null
            ? null
            : BigInt(data.sourceSyncedAt)
          : undefined,
      updatedAt: at,
    },
  })
}

export async function promote(params: {
  targetArtifact: GuidanceArtifactInput
  revision: GuidanceRevisionInput
  actor: GuidanceActor
}) {
  const at = BigInt(Math.floor(Date.now() / 1000))
  const { targetArtifact, revision: revInput, actor } = params
  return prisma.$transaction(async (tx) => {
    const artRow = await tx.guidanceArtifact.create({
      data: {
        ...targetArtifact,
        id: generateId('guidanceArtifact'),
        scopeKey: guidanceScopeKey(
          targetArtifact.scopeType,
          targetArtifact.scopeId
        ),
        sourceSyncedAt:
          targetArtifact.sourceSyncedAt === null
            ? null
            : BigInt(targetArtifact.sourceSyncedAt),
        managedBy: 'console',
        createdAt: at,
        updatedAt: at,
      },
    })
    const revRow = await tx.guidanceRevision.create({
      data: {
        ...revInput,
        id: generateId('guidanceRevision'),
        guidanceId: artRow.id,
        revision: 1,
        checksum: guidanceBodyDigest(revInput.bodyMarkdown),
        source: 'console',
        createdByUserId: actor.operatorId ?? actor.actorId,
        createdAt: at,
      },
    })
    await tx.guidanceAudit.createMany({
      data: [
        {
          id: generateId('guidanceAudit'),
          guidanceId: artRow.id,
          revisionId: null,
          action: 'created',
          ...auditActor(actor),
          createdAt: at,
        },
        {
          id: generateId('guidanceAudit'),
          guidanceId: artRow.id,
          revisionId: revRow.id,
          action: 'drafted',
          ...auditActor(actor),
          createdAt: at,
        },
      ],
    })
    return {
      artifact: artifact(artRow),
      revision: revision(revRow),
    }
  })
}

/** Resolve a repository ID or remote URL to a registered Repository ID within the tenant. */
export async function resolveRepositoryId(
  tenantId: string,
  repositoryRef: string
): Promise<string | null> {
  const byId = await prisma.repository.findFirst({
    where: { tenantId, id: repositoryRef },
    select: { id: true },
  })
  if (byId) return byId.id

  const normalized = normalizeRemoteUrl(repositoryRef)
  if (!normalized) return null
  const repos = await prisma.repository.findMany({
    where: { tenantId, url: { not: null } },
    select: { id: true, url: true },
  })
  const matched = repos.find(
    (repo) => repo.url && normalizeRemoteUrl(repo.url) === normalized
  )
  return matched?.id ?? null
}

/** Read the snapshot pinning guidance for a running Brief execution, if one exists. */
export async function briefSnapshotForExecution(
  tenantId: string,
  executionId: string
): Promise<BriefSnapshot | null> {
  const row = await prisma.execution.findFirst({
    where: { id: executionId, tenantId },
    select: {
      briefSnapshot: true,
      brief: { select: { snapshot: true } },
    },
  })
  if (!row) return null
  const execSnap = briefSnapshotSchema.safeParse(row.briefSnapshot)
  const briefSnap = briefSnapshotSchema.safeParse(row.brief?.snapshot)
  if (!execSnap.success && !briefSnap.success) return null
  if (!execSnap.success) return briefSnap.data!
  if (!briefSnap.success) return execSnap.data!
  const mergedGuidance = [...briefSnap.data.guidance]
  const seen = new Set(mergedGuidance.map((item) => item.slug))
  for (const item of execSnap.data.guidance) {
    if (!seen.has(item.slug)) {
      seen.add(item.slug)
      mergedGuidance.push(item)
    }
  }
  return { ...briefSnap.data, guidance: mergedGuidance }
}

/** Load exact pinned guidance revisions so running Briefs keep their snapshotted set. */
export async function entriesForRevisionIds(
  organizationId: string,
  revisionIds: readonly string[]
): Promise<GuidanceEntry[]> {
  if (revisionIds.length === 0) return []
  const rows = await prisma.guidanceRevision.findMany({
    where: {
      id: { in: [...revisionIds] },
      artifact: visibleWhere(organizationId),
    },
    include: { artifact: true },
  })
  return rows.map((row) => ({
    artifact: {
      ...artifact(row.artifact),
      status: 'published',
      stableRevisionId: row.id,
      canaryRevisionId: row.id,
    },
    revision: revision(row, { published: true }),
  }))
}

const repositoryMetaSelect = {
  id: true,
  name: true,
  url: true,
  githubConnection: { select: { fullName: true } },
} as const

function repositoryMeta(row: {
  id: string
  name: string
  url: string | null
  githubConnection: { fullName: string } | null
}) {
  return {
    id: row.id,
    name: row.name,
    fullName: row.githubConnection?.fullName ?? null,
    url: row.url,
  }
}

export async function findRepositoryMeta(
  tenantId: string,
  repositoryRef: string
): Promise<{
  id: string
  name: string
  fullName: string | null
  url: string | null
} | null> {
  const byId = await prisma.repository.findFirst({
    where: { tenantId, id: repositoryRef },
    select: repositoryMetaSelect,
  })
  if (byId) return repositoryMeta(byId)

  const normalized = normalizeRemoteUrl(repositoryRef)
  if (!normalized) return null
  const repos = await prisma.repository.findMany({
    where: { tenantId, url: { not: null } },
    select: repositoryMetaSelect,
  })
  const match = repos.find(
    (repo) => repo.url && normalizeRemoteUrl(repo.url) === normalized
  )
  return match ? repositoryMeta(match) : null
}

/** Resolve repository ID, its projects (registered or software-bound), and their teams. */
export async function resolveRepositoryGuidanceContext(
  tenantId: string,
  repositoryRef: string
): Promise<{
  repositoryId: string | null
  projectIds: string[]
  teamIds: string[]
}> {
  const repositoryId = await resolveRepositoryId(tenantId, repositoryRef)
  if (!repositoryId) {
    return { repositoryId: null, projectIds: [], teamIds: [] }
  }
  const [directLinks, softwareLinks] = await Promise.all([
    prisma.projectRepository.findMany({
      where: { tenantId, repositoryId },
      select: { projectId: true },
    }),
    prisma.softwareBindingLink.findMany({
      where: {
        tenantId,
        ownerType: 'software-entity',
        binding: { repositoryId },
      },
      select: { projectId: true },
    }),
  ])
  const projectIds = [
    ...new Set([
      ...directLinks.map((row) => row.projectId),
      ...softwareLinks.map((row) => row.projectId),
    ]),
  ]
  if (projectIds.length === 0) {
    return { repositoryId, projectIds: [], teamIds: [] }
  }
  const projectTeams = await prisma.projectTeam.findMany({
    where: { tenantId, projectId: { in: projectIds } },
    select: { teamId: true, role: true },
  })
  const teamIds = [
    ...new Set(
      [...projectTeams]
        .sort((a, b) =>
          a.role === 'lead' && b.role !== 'lead'
            ? -1
            : a.role !== 'lead' && b.role === 'lead'
              ? 1
              : 0
        )
        .map((row) => row.teamId)
    ),
  ]
  return { repositoryId, projectIds, teamIds }
}

/** Record a standards-check Verification for a repository. */
export async function recordStandardsCheckVerification(params: {
  tenantId: string
  repositoryId: string
  status: 'passed' | 'failed'
  summary: string
  failureCount: number
  metadata: Prisma.InputJsonValue
}): Promise<{ id: string; repositoryId: string; verifiedAt: number }> {
  const at = BigInt(Math.floor(Date.now() / 1000))
  const id = generateId('verification')
  await prisma.verification.create({
    data: {
      id,
      tenantId: params.tenantId,
      runId: null,
      subjectType: 'repository',
      subjectId: params.repositoryId,
      name: 'standards-check',
      kind: 'standards-check',
      level: 'product',
      command: 'eight76 guidance check',
      status: params.status,
      summary: params.summary,
      failureCount: params.failureCount,
      verifiedAt: at,
      evidenceProvenance: 'cli',
      metadata: params.metadata,
      createdAt: at,
      updatedAt: at,
    },
  })
  return {
    id,
    repositoryId: params.repositoryId,
    verifiedAt: Number(at),
  }
}
