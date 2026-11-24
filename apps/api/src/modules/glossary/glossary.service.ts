import type {
  GlossaryTerm,
  GlossaryTermInput,
  GlossaryTermPatch,
  KnowledgeSource,
  KnowledgeSourceInput,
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
  hiddenProjectIds,
  isUniqueViolation,
  pageOf,
  recordKnowledgeEvent,
  requirePerson,
  resolveProjectScope,
  resolveTenantId,
  type KnowledgeActor,
} from '../software/knowledge.actor.js'

type TermRow = Prisma.GlossaryTermGetPayload<object>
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
  })
  if (!row) return null
  if (row.projectId === null) return row
  if (actor.delegatedProjectId)
    return row.projectId === actor.delegatedProjectId ? row : null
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
  }
  // A term written in Git is edited in Git.
  if (current.source === 'git')
    return {
      data: null,
      error: getError('projects/invalid-request', {
        description: 'This term is written in a repository file; change the file.',
      }),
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
  else if (actor.delegatedProjectId) {
    projectFilter = {
      OR: [{ projectId: null }, { projectId: actor.delegatedProjectId }],
    }
  } else {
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
                ],
              },
            ]
          : []),
      ],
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
async function canAccessRepository(
  tenantId: string,
  repositoryId: string,
  actor: KnowledgeActor,
  access: 'read' | 'write'
): Promise<{ ok: true } | { ok: false; hidden: boolean; error: ProjectsError }> {
  if (actor.kind === 'service' && !actor.readableProjectIds) return { ok: true }
  const links = await prisma.projectRepository.findMany({
    where: { tenantId, repositoryId },
    include: {
      project: { select: { id: true, tenantId: true, visibility: true } },
    },
  })
  if (actor.delegatedProjectId) {
    const linked = links.some(
      (link) => link.projectId === actor.delegatedProjectId
    )
    return linked
      ? { ok: true }
      : {
          ok: false,
          hidden: true,
          error: getError(
            access === 'read'
              ? 'projects/knowledge-source-not-found'
              : 'projects/forbidden'
          ),
        }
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
  for (const link of links) {
    if (!(await canReadProject(link.project, actor)))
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
  }
  if (access === 'write') {
    let writable = false
    for (const link of links) {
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
    select: { repositoryId: true },
  })
  if (!row) return false
  const link = await prisma.projectRepository.findFirst({
    where: {
      tenantId: tenant.tenantId,
      repositoryId: row.repositoryId,
      projectId,
    },
    select: { id: true },
  })
  return link !== null
}

/** A repository file that owns a record. Sync creates and refreshes it; a missing file keeps the record. */
export async function upsertSource(
  actor: KnowledgeActor,
  organizationId: string,
  input: KnowledgeSourceInput
): Promise<ServiceResult<KnowledgeSource>> {
  const tenant = await resolveTenantId(organizationId)
  if (tenant.error) return { data: null, error: tenant.error }
  const repository = await prisma.repository.findFirst({
    where: { id: input.repositoryId, tenantId: tenant.tenantId },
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
    tenant.tenantId,
    repository.id,
    actor,
    'write'
  )
  if (!access.ok) return { data: null, error: access.error }
  const at = toDbUnixSeconds(nowUnixSeconds())
  const row = await prisma.$transaction(async (tx) => {
    const existing = await tx.knowledgeSource.findUnique({
      where: {
        tenantId_repositoryId_path: {
          tenantId: tenant.tenantId,
          repositoryId: input.repositoryId,
          path: input.path,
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
            tenantId: tenant.tenantId,
            repositoryId: input.repositoryId,
            path: input.path,
            createdAt: at,
            ...values,
          },
        })
    await recordKnowledgeEvent(tx, {
      tenantId: tenant.tenantId,
      projectId: null,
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
  const row = await prisma.knowledgeSource.findFirst({
    where: { id: sourceId, tenantId: tenant.tenantId },
  })
  if (!row)
    return { data: null, error: getError('projects/knowledge-source-not-found') }
  const access = await canAccessRepository(
    tenant.tenantId,
    row.repositoryId,
    actor,
    'read'
  )
  if (!access.ok)
    return { data: null, error: getError('projects/knowledge-source-not-found') }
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
  let repositoryAccessFilter: Prisma.KnowledgeSourceWhereInput = {}
  if (actor.delegatedProjectId) {
    repositoryAccessFilter = {
      repository: {
        projectLinks: {
          some: { tenantId, projectId: actor.delegatedProjectId },
        },
      },
    }
  } else if (actor.kind !== 'service' || actor.readableProjectIds) {
    const hidden = await hiddenProjectIds(tenantId, actor)
    repositoryAccessFilter = {
      repository: {
        projectLinks: {
          some: { tenantId },
          ...(hidden.length > 0
            ? { none: { tenantId, projectId: { in: hidden } } }
            : {}),
        },
      },
    }
  }
  const limit = Math.min(filters.limit ?? DEFAULT_PAGE, MAX_PAGE)
  if (
    filters.after &&
    !(await prisma.knowledgeSource.findFirst({
      where: {
        id: filters.after,
        tenantId,
        ...repositoryAccessFilter,
      },
      select: { id: true },
    }))
  ) {
    return {
      data: pageOf<KnowledgeSource>([], limit, '/knowledge-sources'),
      error: null,
    }
  }
  const rows = await prisma.knowledgeSource.findMany({
    where: {
      tenantId,
      ...repositoryAccessFilter,
      ...(filters.kind ? { kind: filters.kind } : {}),
      ...(filters.state ? { state: filters.state } : {}),
      ...(filters.repository ? { repositoryId: filters.repository } : {}),
    },
    orderBy: [{ path: 'asc' }, { id: 'asc' }],
    take: limit + 1,
    ...(filters.after ? { cursor: { id: filters.after }, skip: 1 } : {}),
  })
  const page = pageOf(rows, limit, '/knowledge-sources')
  return { data: { ...page, data: page.data.map(serializeSource) }, error: null }
}
