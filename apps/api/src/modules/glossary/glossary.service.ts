import {
  normalizeKnowledgePath,
  type GlossaryTerm,
  type GlossaryTermInput,
  type GlossaryTermPatch,
  type KnowledgeSource,
  type KnowledgeSourceInput,
} from '@876/projects/contracts'

import { prisma } from '../../db/index.js'
import type { Prisma } from '../../db/generated/prisma/client.js'
import { getError, type ProjectsError } from '../../http/errors.js'
import type { ServiceResult } from '../../http/result.js'
import { generateId } from '../../platform/ids.js'
import { nowUnixSeconds, toDbUnixSeconds } from '../../platform/timestamps.js'
import {
  DEFAULT_PAGE,
  MAX_PAGE,
  canReadProject,
  canWriteProject,
  canWriteSharedScope,
  hiddenProjectIds,
  isUniqueViolation,
  pageOf,
  recordKnowledgeEvent,
  requirePerson,
  resolveProjectScope,
  resolveTenantId,
  type KnowledgeActor,
} from '../software/knowledge.actor.js'
import {
  canReadKnowledgeSource,
  loadRepositoryLinks,
  loadSourceOwners,
  resolvePathScopeForRepository,
  resolveSourceOwnerProjectId,
} from './glossary.scope.js'

type TermRow = Prisma.GlossaryTermGetPayload<object> & {
  knowledgeSource?: { path: string; state: string } | null
}
type SourceRow = Prisma.KnowledgeSourceGetPayload<object>

export function serializeTerm(row: TermRow): GlossaryTerm {
  return {
    object: 'projects.glossary-term',
    id: row.id,
    projectId: row.projectId,
    context: row.context,
    term: row.term,
    definition: row.definition,
    avoid: row.avoid,
    status: row.status as GlossaryTerm['status'],
    source: row.source as GlossaryTerm['source'],
    knowledgeSourceId: row.knowledgeSourceId,
    ...(row.knowledgeSource !== undefined
      ? {
          sourcePath: row.knowledgeSource?.path ?? null,
          sourceState:
            (row.knowledgeSource?.state as KnowledgeSource['state']) ?? null,
        }
      : {}),
    revision: row.revision,
    createdAt: Number(row.createdAt),
    updatedAt: Number(row.updatedAt),
  }
}

export function serializeSource(row: SourceRow): KnowledgeSource {
  return {
    object: 'projects.knowledge-source',
    id: row.id,
    repositoryId: row.repositoryId,
    path: row.path,
    kind: row.kind as KnowledgeSource['kind'],
    recordType: row.recordType,
    recordId: row.recordId,
    contentHash: row.contentHash,
    commit: row.commit,
    state: row.state as KnowledgeSource['state'],
    lastSeenAt: Number(row.lastSeenAt),
    createdAt: Number(row.createdAt),
    updatedAt: Number(row.updatedAt),
  }
}

/** A term the caller may read: shared, or in a project they can read. */
async function readableTerm(
  actor: KnowledgeActor,
  tenantId: string,
  termId: string
): Promise<TermRow | null> {
  const row = await prisma.glossaryTerm.findFirst({
    where: { id: termId, tenantId },
    include: {
      knowledgeSource: { select: { path: true, state: true } },
    },
  })
  if (!row) return null
  if (row.projectId === null) return row
  const project = await prisma.project.findFirst({
    where: { id: row.projectId, tenantId },
    select: { id: true, tenantId: true, visibility: true },
  })
  if (!project) return null
  return (await canReadProject(project, actor)) ? row : null
}

export async function createTerm(
  actor: KnowledgeActor,
  organizationId: string,
  input: GlossaryTermInput
): Promise<ServiceResult<GlossaryTerm>> {
  const tenant = await resolveTenantId(organizationId)
  if (tenant.error) return { data: null, error: tenant.error }
  let projectId: string | null = null
  if (input.project) {
    const resolved = await resolveProjectScope(
      organizationId,
      input.project,
      actor,
      'write'
    )
    if (resolved.error) return { data: null, error: resolved.error }
    projectId = resolved.scope.projectId
  } else {
    const shared = await canWriteSharedScope(tenant.tenantId, actor)
    if (!shared.ok) return { data: null, error: shared.error }
  }
  const status = input.status ?? 'proposed'
  if (status === 'agreed') {
    const refusal = requirePerson(actor)
    if (refusal) return { data: null, error: refusal }
  }
  const at = toDbUnixSeconds(nowUnixSeconds())
  try {
    const row = await prisma.$transaction(async (tx) => {
      const created = await tx.glossaryTerm.create({
        data: {
          id: generateId('glossaryTerm'),
          tenantId: tenant.tenantId,
          projectId,
          context: input.context ?? '',
          term: input.term,
          definition: input.definition,
          avoid: input.avoid ?? [],
          status,
          source: 'manual',
          createdByUserId: actor.userId,
          createdByExecutionId: actor.executionId,
          createdAt: at,
          updatedAt: at,
        },
      })
      await recordKnowledgeEvent(tx, {
        tenantId: tenant.tenantId,
        projectId,
        actor,
        entityType: 'glossary-term',
        entityId: created.id,
        eventType: 'glossary_term.created',
        at,
        metadata: { status },
      })
      return created
    })
    return { data: serializeTerm(row), error: null }
  } catch (error) {
    if (isUniqueViolation(error))
      return { data: null, error: getError('projects/knowledge-duplicate') }
    throw error
  }
}

export async function updateTerm(
  actor: KnowledgeActor,
  organizationId: string,
  termId: string,
  patch: GlossaryTermPatch
): Promise<ServiceResult<GlossaryTerm>> {
  const tenant = await resolveTenantId(organizationId)
  if (tenant.error) return { data: null, error: tenant.error }
  const current = await readableTerm(actor, tenant.tenantId, termId)
  if (!current)
    return { data: null, error: getError('projects/glossary-term-not-found') }
  if (current.projectId !== null) {
    const project = await prisma.project.findFirst({
      where: { id: current.projectId, tenantId: tenant.tenantId },
      select: { id: true, tenantId: true, visibility: true },
    })
    if (!project)
      return { data: null, error: getError('projects/glossary-term-not-found') }
    const writeAccess = await canWriteProject(project, actor)
    if (!writeAccess.ok) return { data: null, error: writeAccess.error }
  } else {
    const shared = await canWriteSharedScope(tenant.tenantId, actor)
    if (!shared.ok) return { data: null, error: shared.error }
  }
  // A term written in Git is edited in Git.
  if (current.source === 'git') {
    const filePath =
      current.knowledgeSource?.path ??
      (current.knowledgeSourceId
        ? (
            await prisma.knowledgeSource.findFirst({
              where: { id: current.knowledgeSourceId, tenantId: tenant.tenantId },
              select: { path: true },
            })
          )?.path
        : null) ??
      'GLOSSARY.md'
    return {
      data: null,
      error: getError('projects/knowledge-git-owned', {
        params: { record: 'glossary term', path: filePath },
      }),
    }
  }
  if (current.revision !== patch.expectedRevision)
    return { data: null, error: getError('projects/knowledge-conflict') }
  if (
    (patch.status === 'agreed' && current.status !== 'agreed') ||
    (current.status === 'agreed' &&
      (patch.status !== undefined ||
        patch.term !== undefined ||
        patch.definition !== undefined ||
        patch.avoid !== undefined))
  ) {
    const refusal = requirePerson(actor)
    if (refusal) return { data: null, error: refusal }
  }
  const avoidChanged =
    patch.avoid !== undefined &&
    (patch.avoid.length !== current.avoid.length ||
      patch.avoid.some((item, index) => item !== current.avoid[index]))
  const changed =
    (patch.term !== undefined && patch.term !== current.term) ||
    (patch.definition !== undefined && patch.definition !== current.definition) ||
    avoidChanged ||
    (patch.status !== undefined && patch.status !== current.status)
  if (!changed) return { data: serializeTerm(current), error: null }
  const at = toDbUnixSeconds(nowUnixSeconds())
  try {
    const row = await prisma.$transaction(async (tx) => {
      // Claim the revision before writing history so concurrent PATCHes fail with 409 conflict, never duplicate revision.
      const claimed = await tx.glossaryTerm.updateMany({
        where: { id: current.id, revision: current.revision },
        data: {
          ...(patch.term !== undefined ? { term: patch.term } : {}),
          ...(patch.definition !== undefined
            ? { definition: patch.definition }
            : {}),
          ...(patch.avoid !== undefined ? { avoid: patch.avoid } : {}),
          ...(patch.status !== undefined ? { status: patch.status } : {}),
          revision: current.revision + 1,
          updatedAt: at,
        },
      })
      if (claimed.count !== 1) throw new ConflictError()
      await tx.glossaryTermRevision.create({
        data: {
          id: generateId('glossaryTermRevision'),
          tenantId: current.tenantId,
          termId: current.id,
          revision: current.revision,
          term: current.term,
          definition: current.definition,
          avoid: current.avoid,
          status: current.status,
          note: patch.note ?? null,
          createdByUserId: actor.userId,
          createdByExecutionId: actor.executionId,
          createdAt: at,
        },
      })
      const updated = await tx.glossaryTerm.findUniqueOrThrow({
        where: { id: current.id },
      })
      await recordKnowledgeEvent(tx, {
        tenantId: current.tenantId,
        projectId: current.projectId,
        actor,
        entityType: 'glossary-term',
        entityId: updated.id,
        eventType: 'glossary_term.updated',
        at,
        metadata: { revision: updated.revision, status: updated.status },
      })
      return updated
    })
    return { data: serializeTerm(row), error: null }
  } catch (error) {
    if (error instanceof ConflictError)
      return { data: null, error: getError('projects/knowledge-conflict') }
    if (isUniqueViolation(error))
      return { data: null, error: getError('projects/knowledge-duplicate') }
    throw error
  }
}

class ConflictError extends Error {}

export async function findTermProjectId(
  organizationId: string,
  termId: string
): Promise<{ found: true; projectId: string | null } | { found: false }> {
  const tenant = await resolveTenantId(organizationId)
  if (tenant.error) return { found: false }
  const row = await prisma.glossaryTerm.findFirst({
    where: { id: termId, tenantId: tenant.tenantId },
    select: { projectId: true },
  })
  return row ? { found: true, projectId: row.projectId } : { found: false }
}

export async function getTerm(
  actor: KnowledgeActor,
  organizationId: string,
  termId: string
): Promise<ServiceResult<GlossaryTerm>> {
  const tenant = await resolveTenantId(organizationId)
  if (tenant.error) return { data: null, error: tenant.error }
  const row = await readableTerm(actor, tenant.tenantId, termId)
  return row
    ? { data: serializeTerm(row), error: null }
    : { data: null, error: getError('projects/glossary-term-not-found') }
}

export async function listTerms(
  actor: KnowledgeActor,
  organizationId: string,
  filters: {
    project?: string
    shared?: boolean
    status?: string
    q?: string
    limit?: number
    after?: string
  }
) {
  const tenant = await resolveTenantId(organizationId)
  if (tenant.error) return { data: null, error: tenant.error }
  const tenantId = tenant.tenantId
  let projectFilter: Prisma.GlossaryTermWhereInput = {}
  if (filters.project) {
    const resolved = await resolveProjectScope(organizationId, filters.project, actor)
    if (resolved.error) return { data: null, error: resolved.error }
    // A project's terms and the terms every project shares.
    projectFilter = {
      OR: [{ projectId: resolved.scope.projectId }, { projectId: null }],
    }
  } else if (filters.shared) projectFilter = { projectId: null }
  else {
    const hidden = await hiddenProjectIds(tenantId, actor)
    projectFilter = {
      OR: [{ projectId: null }, { projectId: { notIn: hidden } }],
    }
  }
  const limit = Math.min(filters.limit ?? DEFAULT_PAGE, MAX_PAGE)
  if (
    filters.after &&
    !(await prisma.glossaryTerm.findFirst({
      where: { AND: [{ id: filters.after }, { tenantId }, projectFilter] },
      select: { id: true },
    }))
  ) {
    return {
      data: pageOf<GlossaryTerm>([], limit, '/glossary-terms'),
      error: null,
    }
  }
  const rows = await prisma.glossaryTerm.findMany({
    where: {
      AND: [
        { tenantId },
        projectFilter,
        ...(filters.status ? [{ status: filters.status }] : []),
        ...(filters.q
          ? [
              {
                OR: [
                  { term: { contains: filters.q, mode: 'insensitive' as const } },
                  {
                    definition: {
                      contains: filters.q,
                      mode: 'insensitive' as const,
                    },
                  },
                  {
                    context: {
                      contains: filters.q,
                      mode: 'insensitive' as const,
                    },
                  },
                  { avoid: { has: filters.q } },
                ],
              },
            ]
          : []),
      ],
    },
    include: {
      knowledgeSource: { select: { path: true, state: true } },
    },
    orderBy: [{ term: 'asc' }, { id: 'asc' }],
    take: limit + 1,
    ...(filters.after ? { cursor: { id: filters.after }, skip: 1 } : {}),
  })
  const page = pageOf(rows, limit, '/glossary-terms')
  return { data: { ...page, data: page.data.map(serializeTerm) }, error: null }
}

// -- Knowledge sources --------------------------------------------------------

/**
 * Checks whether an actor may read or write KnowledgeSources for a repository.
 * Delegated workers/orchestrators are scoped to their granted project; people
 * need readable linked projects (and none hidden) for reads, plus a writable
 * project role above viewer for writes.
 */
export async function canAccessRepository(
  tenantId: string,
  repositoryId: string,
  actor: KnowledgeActor,
  access: 'read' | 'write'
): Promise<{ ok: true } | { ok: false; hidden: boolean; error: ProjectsError }> {
  if (actor.denied) {
    return {
      ok: false,
      hidden: true,
      error: getError(
        access === 'read'
          ? 'projects/knowledge-source-not-found'
          : 'projects/forbidden'
      ),
    }
  }
  if (
    actor.kind === 'service' &&
    !actor.readableProjectIds &&
    !actor.editableProjectIds &&
    !actor.attestedUserId &&
    !actor.membershipId
  )
    return { ok: true }
  const links = await prisma.projectRepository.findMany({
    where: { tenantId, repositoryId },
    include: {
      project: { select: { id: true, tenantId: true, visibility: true } },
    },
  })
  if (actor.delegatedProjectId) {
    const matchedLink = links.find(
      (link) => link.projectId === actor.delegatedProjectId
    )
    if (!matchedLink) {
      return {
        ok: false,
        hidden: true,
        error: getError(
          access === 'read'
            ? 'projects/knowledge-source-not-found'
            : 'projects/forbidden'
        ),
      }
    }
    if (access === 'read') {
      const allowed = await canReadProject(matchedLink.project, actor)
      return allowed
        ? { ok: true }
        : {
            ok: false,
            hidden: true,
            error: getError('projects/knowledge-source-not-found'),
          }
    }
    const writeRes = await canWriteProject(matchedLink.project, actor)
    return writeRes.ok
      ? { ok: true }
      : { ok: false, hidden: writeRes.error.httpStatus === 404, error: writeRes.error }
  }
  if (links.length === 0)
    return {
      ok: false,
      hidden: true,
      error: getError(
        access === 'read'
          ? 'projects/knowledge-source-not-found'
          : 'projects/invalid-request',
        access === 'read'
          ? undefined
          : {
              param: 'repositoryId',
              description: 'The repository is not in this organization.',
            }
      ),
    }
  const readableLinks: typeof links = []
  for (const link of links) {
    if (await canReadProject(link.project, actor)) readableLinks.push(link)
  }
  if (readableLinks.length === 0)
    return {
      ok: false,
      hidden: true,
      error: getError(
        access === 'read'
          ? 'projects/knowledge-source-not-found'
          : 'projects/invalid-request',
        access === 'read'
          ? undefined
          : {
              param: 'repositoryId',
              description: 'The repository is not in this organization.',
            }
      ),
    }
  if (access === 'write') {
    let writable = false
    for (const link of readableLinks) {
      const result = await canWriteProject(link.project, actor)
      if (result.ok) {
        writable = true
        break
      }
    }
    if (!writable)
      return {
        ok: false,
        hidden: false,
        error: getError('projects/forbidden'),
      }
  }
  return { ok: true }
}

export async function isRepositoryInProject(
  organizationId: string,
  repositoryId: string,
  projectId: string
): Promise<boolean> {
  const tenant = await resolveTenantId(organizationId)
  if (tenant.error) return false
  const link = await prisma.projectRepository.findFirst({
    where: { tenantId: tenant.tenantId, repositoryId, projectId },
    select: { id: true },
  })
  return link !== null
}

export async function isKnowledgeSourceInProject(
  organizationId: string,
  sourceId: string,
  projectId: string
): Promise<boolean> {
  const tenant = await resolveTenantId(organizationId)
  if (tenant.error) return false
  const row = await prisma.knowledgeSource.findFirst({
    where: { id: sourceId, tenantId: tenant.tenantId },
  })
  if (!row) return false
  const repoLinksMap = await loadRepositoryLinks(tenant.tenantId, [
    row.repositoryId,
  ])
  const repoLinks = repoLinksMap.get(row.repositoryId) ?? []
  if (!repoLinks.some((link) => link.projectId === projectId)) return false
  const owners = await loadSourceOwners(tenant.tenantId, [row])
  const resolvedOwner = resolveSourceOwnerProjectId(row, owners, repoLinks)
  return canReadKnowledgeSource(
    row,
    {
      kind: 'agent',
      userId: null,
      executionId: null,
      delegatedProjectId: projectId,
    },
    resolvedOwner,
    repoLinks,
    new Set()
  )
}

/**
 * Worker authorization for `PUT /knowledge-sources` (B3): a delegated token
 * may upsert only a non-map source whose normalized path, existing source (if
 * any), and target/existing Decision record all belong to its granted project.
 */
export async function isKnowledgeUpsertInProject(
  organizationId: string,
  projectId: string,
  body: Record<string, unknown>
): Promise<boolean> {
  if (
    typeof body.repositoryId !== 'string' ||
    !body.repositoryId.trim() ||
    typeof body.path !== 'string' ||
    !body.path.trim() ||
    typeof body.kind !== 'string' ||
    !body.kind.trim() ||
    body.kind === 'glossary-map'
  ) {
    return false
  }
  const tenant = await resolveTenantId(organizationId)
  if (tenant.error) return false
  const tenantId = tenant.tenantId
  const repoLinksMap = await loadRepositoryLinks(tenantId, [body.repositoryId])
  const repoLinks = repoLinksMap.get(body.repositoryId) ?? []
  if (!repoLinks.some((link) => link.projectId === projectId)) return false
  const normPath = normalizeKnowledgePath(body.path)
  const dest = resolvePathScopeForRepository(body.kind, normPath, repoLinks)
  if (!dest || dest.projectId !== projectId) return false
  const existing = await prisma.knowledgeSource.findUnique({
    where: {
      tenantId_repositoryId_path: {
        tenantId,
        repositoryId: body.repositoryId,
        path: normPath,
      },
    },
  })
  if (existing) {
    if (existing.kind === 'glossary-map') return false
    const owners = await loadSourceOwners(tenantId, [existing])
    const existingOwner = resolveSourceOwnerProjectId(
      existing,
      owners,
      repoLinks
    )
    if (existingOwner !== projectId) return false
  }
  const effectiveRecordType =
    typeof body.recordType === 'string'
      ? body.recordType
      : (existing?.recordType ?? null)
  const effectiveRecordId =
    typeof body.recordId === 'string'
      ? body.recordId
      : (existing?.recordId ?? null)
  if (effectiveRecordType === 'decision' && effectiveRecordId) {
    const decision = await prisma.decision.findFirst({
      where: { id: effectiveRecordId, tenantId },
      select: { id: true, projectId: true, provenance: true },
    })
    if (
      !decision ||
      decision.provenance !== 'git' ||
      decision.projectId !== projectId
    ) {
      return false
    }
  }
  return true
}

/** A repository file that owns a record. Sync creates and refreshes it; a missing file keeps the record. */
export async function upsertSource(
  actor: KnowledgeActor,
  organizationId: string,
  input: KnowledgeSourceInput
): Promise<ServiceResult<KnowledgeSource>> {
  const tenant = await resolveTenantId(organizationId)
  if (tenant.error) return { data: null, error: tenant.error }
  const tenantId = tenant.tenantId
  const repository = await prisma.repository.findFirst({
    where: { id: input.repositoryId, tenantId },
    select: { id: true },
  })
  if (!repository)
    return {
      data: null,
      error: getError('projects/invalid-request', {
        param: 'repositoryId',
        description: 'The repository is not in this organization.',
      }),
    }
  const access = await canAccessRepository(
    tenantId,
    repository.id,
    actor,
    'write'
  )
  if (!access.ok) return { data: null, error: access.error }

  const normPath = normalizeKnowledgePath(input.path)
  const repoLinksMap = await loadRepositoryLinks(tenantId, [repository.id])
  const repoLinks = repoLinksMap.get(repository.id) ?? []

  // Enforce per-project / shared-scope write authority for the normalized path (B3).
  const destination = resolvePathScopeForRepository(
    input.kind,
    normPath,
    repoLinks
  )
  if (destination) {
    const destAccess = await canWriteProject(destination.project, actor)
    if (!destAccess.ok) {
      return {
        data: null,
        error: actor.delegatedProjectId
          ? getError('projects/forbidden')
          : destAccess.error,
      }
    }
  } else {
    const sharedAccess = await canWriteSharedScope(tenantId, actor)
    if (!sharedAccess.ok) return { data: null, error: sharedAccess.error }
  }

  const existingBeforeTx = await prisma.knowledgeSource.findUnique({
    where: {
      tenantId_repositoryId_path: {
        tenantId,
        repositoryId: input.repositoryId,
        path: normPath,
      },
    },
  })
  if (existingBeforeTx) {
    const owners = await loadSourceOwners(tenantId, [existingBeforeTx])
    const existingOwner = resolveSourceOwnerProjectId(
      existingBeforeTx,
      owners,
      repoLinks
    )
    if (existingOwner === null) {
      const sharedAccess = await canWriteSharedScope(tenantId, actor)
      if (!sharedAccess.ok) return { data: null, error: sharedAccess.error }
    } else {
      const ownerProject = await prisma.project.findFirst({
        where: { id: existingOwner, tenantId },
        select: { id: true, tenantId: true, visibility: true },
      })
      if (!ownerProject) {
        return { data: null, error: getError('projects/forbidden') }
      }
      const ownerAccess = await canWriteProject(ownerProject, actor)
      if (!ownerAccess.ok) {
        return {
          data: null,
          error: actor.delegatedProjectId
            ? getError('projects/forbidden')
            : ownerAccess.error,
        }
      }
    }
  }

  // A file may own only a Decision that was itself written in Git, in a
  // project (or shared scope) the caller can write — validated for both
  // caller-supplied and preserved existing recordId (B3).
  const effectiveRecordType =
    input.recordType ?? existingBeforeTx?.recordType ?? null
  const effectiveRecordId =
    input.recordId ?? existingBeforeTx?.recordId ?? null
  if (effectiveRecordType === 'decision' && effectiveRecordId) {
    const decision = await prisma.decision.findFirst({
      where: { id: effectiveRecordId, tenantId },
      select: { id: true, projectId: true, provenance: true },
    })
    if (!decision)
      return {
        data: null,
        error: getError('projects/invalid-request', {
          param: 'recordId',
          description: 'The decision is not in this organization.',
        }),
      }
    if (decision.provenance !== 'git')
      return { data: null, error: getError('projects/forbidden') }
    if (decision.projectId) {
      const project = await prisma.project.findFirst({
        where: { id: decision.projectId, tenantId },
        select: { id: true, tenantId: true, visibility: true },
      })
      if (!project)
        return { data: null, error: getError('projects/project-not-found') }
      const writeAccess = await canWriteProject(project, actor)
      if (!writeAccess.ok) {
        return {
          data: null,
          error: actor.delegatedProjectId
            ? getError('projects/forbidden')
            : writeAccess.error,
        }
      }
    } else {
      const sharedAccess = await canWriteSharedScope(tenantId, actor)
      if (!sharedAccess.ok) return { data: null, error: sharedAccess.error }
    }
  }
  const at = toDbUnixSeconds(nowUnixSeconds())
  const row = await prisma.$transaction(async (tx) => {
    const existing = await tx.knowledgeSource.findUnique({
      where: {
        tenantId_repositoryId_path: {
          tenantId,
          repositoryId: input.repositoryId,
          path: normPath,
        },
      },
    })
    const changed = existing !== null && existing.contentHash !== input.contentHash
    const state = input.state ?? (changed ? 'changed' : 'current')
    const values = {
      kind: input.kind,
      recordType: input.recordType ?? existing?.recordType ?? null,
      recordId: input.recordId ?? existing?.recordId ?? null,
      contentHash: input.contentHash,
      commit: input.commit ?? null,
      state,
      lastSeenAt: at,
      updatedAt: at,
    }
    const saved = existing
      ? await tx.knowledgeSource.update({ where: { id: existing.id }, data: values })
      : await tx.knowledgeSource.create({
          data: {
            id: generateId('knowledgeSource'),
            tenantId,
            repositoryId: input.repositoryId,
            path: normPath,
            createdAt: at,
            ...values,
          },
        })
    await recordKnowledgeEvent(tx, {
      tenantId,
      projectId: destination?.projectId ?? null,
      actor,
      entityType: 'knowledge-source',
      entityId: saved.id,
      eventType: existing ? 'knowledge_source.updated' : 'knowledge_source.created',
      at,
      metadata: { state, kind: saved.kind },
    })
    return saved
  })
  return { data: serializeSource(row), error: null }
}

export async function getSource(
  actor: KnowledgeActor,
  organizationId: string,
  sourceId: string
): Promise<ServiceResult<KnowledgeSource>> {
  const tenant = await resolveTenantId(organizationId)
  if (tenant.error) return { data: null, error: tenant.error }
  const tenantId = tenant.tenantId
  const row = await prisma.knowledgeSource.findFirst({
    where: { id: sourceId, tenantId },
  })
  if (!row)
    return { data: null, error: getError('projects/knowledge-source-not-found') }
  const access = await canAccessRepository(
    tenantId,
    row.repositoryId,
    actor,
    'read'
  )
  if (!access.ok)
    return { data: null, error: getError('projects/knowledge-source-not-found') }
  const needsPerSourceCheck =
    Boolean(actor.delegatedProjectId) ||
    actor.kind !== 'service' ||
    Boolean(actor.readableProjectIds) ||
    Boolean(actor.attestedUserId)
  if (needsPerSourceCheck) {
    const [owners, repoLinksMap, hidden] = await Promise.all([
      loadSourceOwners(tenantId, [row]),
      loadRepositoryLinks(tenantId, [row.repositoryId]),
      actor.delegatedProjectId
        ? Promise.resolve<string[]>([])
        : hiddenProjectIds(tenantId, actor),
    ])
    const repoLinks = repoLinksMap.get(row.repositoryId) ?? []
    const resolvedOwner = resolveSourceOwnerProjectId(row, owners, repoLinks)
    if (
      !canReadKnowledgeSource(
        row,
        actor,
        resolvedOwner,
        repoLinks,
        new Set(hidden)
      )
    ) {
      return {
        data: null,
        error: getError('projects/knowledge-source-not-found'),
      }
    }
  }
  return { data: serializeSource(row), error: null }
}

export async function listSources(
  actor: KnowledgeActor,
  organizationId: string,
  filters: {
    kind?: string
    state?: string
    repository?: string
    limit?: number
    after?: string
  }
) {
  const tenant = await resolveTenantId(organizationId)
  if (tenant.error) return { data: null, error: tenant.error }
  const tenantId = tenant.tenantId
  const limit = Math.min(filters.limit ?? DEFAULT_PAGE, MAX_PAGE)
  const needsPerSourceFilter =
    Boolean(actor.delegatedProjectId) ||
    actor.kind !== 'service' ||
    Boolean(actor.readableProjectIds) ||
    Boolean(actor.attestedUserId)

  const baseWhere: Prisma.KnowledgeSourceWhereInput = {
    tenantId,
    ...(filters.kind ? { kind: filters.kind } : {}),
    ...(filters.state ? { state: filters.state } : {}),
    ...(filters.repository ? { repositoryId: filters.repository } : {}),
  }

  if (!needsPerSourceFilter) {
    if (
      filters.after &&
      !(await prisma.knowledgeSource.findFirst({
        where: { id: filters.after, tenantId },
        select: { id: true },
      }))
    ) {
      return {
        data: pageOf<KnowledgeSource>([], limit, '/knowledge-sources'),
        error: null,
      }
    }
    const rows = await prisma.knowledgeSource.findMany({
      where: baseWhere,
      orderBy: [{ path: 'asc' }, { id: 'asc' }],
      take: limit + 1,
      ...(filters.after ? { cursor: { id: filters.after }, skip: 1 } : {}),
    })
    const page = pageOf(rows, limit, '/knowledge-sources')
    return { data: { ...page, data: page.data.map(serializeSource) }, error: null }
  }

  const hidden = actor.delegatedProjectId
    ? []
    : await hiddenProjectIds(tenantId, actor)
  const hiddenSet = new Set(hidden)
  const repositoryAccessFilter: Prisma.KnowledgeSourceWhereInput =
    actor.delegatedProjectId
      ? {
          repository: {
            projectLinks: {
              some: { tenantId, projectId: actor.delegatedProjectId },
            },
          },
        }
      : {
          repository: {
            projectLinks: {
              some: {
                tenantId,
                ...(hidden.length > 0 ? { projectId: { notIn: hidden } } : {}),
              },
            },
          },
        }

  const filterReadable = async (candidates: SourceRow[]): Promise<SourceRow[]> => {
    if (candidates.length === 0) return []
    const [owners, repoLinksMap] = await Promise.all([
      loadSourceOwners(tenantId, candidates),
      loadRepositoryLinks(
        tenantId,
        candidates.map((row) => row.repositoryId)
      ),
    ])
    return candidates.filter((row) => {
      const repoLinks = repoLinksMap.get(row.repositoryId) ?? []
      const resolvedOwner = resolveSourceOwnerProjectId(row, owners, repoLinks)
      return canReadKnowledgeSource(
        row,
        actor,
        resolvedOwner,
        repoLinks,
        hiddenSet
      )
    })
  }

  if (filters.after) {
    const cursorRow = await prisma.knowledgeSource.findFirst({
      where: { id: filters.after, tenantId, ...repositoryAccessFilter },
    })
    if (!cursorRow || (await filterReadable([cursorRow])).length === 0) {
      return {
        data: pageOf<KnowledgeSource>([], limit, '/knowledge-sources'),
        error: null,
      }
    }
  }

  const readable: SourceRow[] = []
  const seenIds = new Set<string>()
  const batchSize = Math.max((limit + 1) * 2, 100)
  let cursorId = filters.after

  while (readable.length < limit + 1) {
    const batch = await prisma.knowledgeSource.findMany({
      where: { ...baseWhere, ...repositoryAccessFilter },
      orderBy: [{ path: 'asc' }, { id: 'asc' }],
      take: batchSize,
      ...(cursorId ? { cursor: { id: cursorId }, skip: 1 } : {}),
    })
    if (batch.length === 0) break
    const fresh = batch.filter((row) => !seenIds.has(row.id))
    for (const row of fresh) seenIds.add(row.id)
    if (fresh.length === 0) break
    const kept = await filterReadable(fresh)
    for (const row of kept) {
      readable.push(row)
      if (readable.length >= limit + 1) break
    }
    const nextCursor = batch[batch.length - 1]!.id
    if (batch.length < batchSize || nextCursor === cursorId) break
    cursorId = nextCursor
  }

  const page = pageOf(readable, limit, '/knowledge-sources')
  return { data: { ...page, data: page.data.map(serializeSource) }, error: null }
}
