import { randomUUID } from 'node:crypto'
import { prisma } from '../../db/index.js'
import {
  guidanceArtifactSchema,
  guidanceRevisionSchema,
  guidanceScopeKey,
  type GuidanceArtifact,
  type GuidanceArtifactInput,
  type GuidanceRevisionInput,
} from '@876/projects/guidance'
import {
  guidanceBodyDigest,
  guidanceRevisionFingerprint,
} from '@876/projects/guidance/digest'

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
  row: Awaited<ReturnType<typeof prisma.guidanceRevision.findFirstOrThrow>>
) {
  return guidanceRevisionSchema.parse({
    ...row,
    createdAt: Number(row.createdAt),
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
export async function teamBelongsToTenant(tenantId: string, teamId: string) {
  return (
    (await prisma.team.findFirst({
      where: { tenantId, id: teamId },
      select: { id: true },
    })) !== null
  )
}
export async function revisions(guidanceId: string) {
  return (
    await prisma.guidanceRevision.findMany({
      where: { guidanceId },
      orderBy: { revision: 'desc' },
      take: 100,
    })
  ).map(revision)
}
export async function retrieveRevision(
  guidanceId: string,
  lookup: { id: string } | { revision: number }
) {
  const row = await prisma.guidanceRevision.findFirst({
    where: { guidanceId, ...lookup },
  })
  return row ? revision(row) : null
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
  return { artifact: artifact(art), revision: revision(rev) }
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
export async function published(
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
  const byId = new Map(rows.map((row) => [row.id, revision(row)]))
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
        id: `gdnc_${randomUUID().replaceAll('-', '')}`,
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
        id: randomUUID(),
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
        id: `gdrv_${randomUUID().replaceAll('-', '')}`,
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
        id: randomUUID(),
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
        id: randomUUID(),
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
      id: randomUUID(),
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
