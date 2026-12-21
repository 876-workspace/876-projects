import { bindingIdentityKey } from './software.binding-identity.js'
import { getLogger } from '../../platform/logger.js'
import type {
  SoftwareBindingInput,
  SoftwareEntityInput,
  SoftwareRelationInput,
  SoftwareWorkLinkInput,
  SoftwareReviewInput,
  SoftwareBindingReviewInput,
} from '@876/projects/contracts'
import {
  CONTRACT_RELATION_KIND_PAIRS,
  normalizeRepositoryPath,
  relationKindsAllowed,
  resolveSourceTarget,
} from '@876/projects/contracts'

import type { Prisma } from '../../db/generated/prisma/client.js'
import { getError, type ProjectsError } from '../../http/errors.js'
import { generateId } from '../../platform/ids.js'
import { nowUnixSeconds, toDbUnixSeconds } from '../../platform/timestamps.js'

import * as delivery from '../delivery/index.js'
import * as projects from '../projects/index.js'
import * as tenants from '../tenants/index.js'
import {
  hiddenProjectIds,
  resolveProjectScope,
  type KnowledgeActor,
} from './knowledge.actor.js'
import * as repository from './software.repository.js'
import { retargetPathBinding } from './software.binding-repair.repository.js'

export async function projectIdentityKinds(
  tenantId: string,
  projectIds: string[]
) {
  if (!projectIds.length) return new Map<string, string[]>()
  const rows = await repository.projectIdentityKinds(tenantId, projectIds)
  const kinds = new Map<string, string[]>()
  for (const row of rows)
    kinds.set(row.projectId, [...(kinds.get(row.projectId) ?? []), row.kind])
  return kinds
}

/**
 * Cross-module accessors. The Docs domain resolves entities, bindings,
 * and Run change sets through these explicit service functions instead
 * of reaching into this module's repository (see module-boundaries).
 */
export function findEntityById(
  tenantId: string,
  projectId: string,
  entityId: string,
  transaction?: Prisma.TransactionClient
) {
  return repository.getById(tenantId, projectId, entityId, transaction)
}

export function findEntityByKey(
  tenantId: string,
  projectId: string,
  key: string
) {
  return repository.getByKey(tenantId, projectId, key)
}

export function createEntity(data: Prisma.SoftwareEntityUncheckedCreateInput) {
  return repository.create(data)
}

export function listEntities(
  tenantId: string,
  projectId: string,
  limit: number
) {
  return repository.listAll(tenantId, projectId, limit)
}

export function findErrorEntityByCode(
  tenantId: string,
  projectId: string,
  code: string
) {
  return repository.findErrorEntityByCode(tenantId, projectId, code)
}

export function countEntitiesByKind(tenantId: string, projectId: string) {
  return repository.countByKind(tenantId, projectId)
}

export function setEntityDocDepth(
  tenantId: string,
  projectId: string,
  entityId: string,
  docDepth: 'stub' | 'outline' | 'documented',
  docPageId?: string | null,
  transaction?: Prisma.TransactionClient
) {
  return repository.setDocDepth(
    tenantId,
    projectId,
    entityId,
    docDepth,
    docPageId,
    transaction
  )
}

export function upsertPathBinding(
  data: Prisma.SoftwareBindingUncheckedCreateInput
) {
  return repository.upsertBinding(data)
}

export function linkBindingToEntity(
  data: Prisma.SoftwareBindingLinkUncheckedCreateInput
) {
  return repository.createBindingLink(data)
}

export function findRunForReconcile(
  tenantId: string,
  projectId: string,
  runId: string
) {
  return repository.findReconcileRun(tenantId, projectId, runId)
}

export async function listEntityRunIds(tenantId: string, entityId: string) {
  const links = await repository.listLinks(tenantId, entityId)
  return links
    .filter((link) => link.subjectType === 'run')
    .map((link) => link.subjectId)
}

export function listRunChanges(tenantId: string, runId: string) {
  return repository.listRunRepositoryChanges(tenantId, runId)
}

export function invalidateObservedBranchChanges(
  tenantId: string,
  repositoryId: string,
  branch: string
) {
  return repository.invalidateObservedBranchChanges(
    tenantId,
    repositoryId,
    branch
  )
}

export async function recordObservedRunChange(
  tenantId: string,
  runId: string,
  repositoryId: string,
  observation: {
    headRevision: string
    headBranch: string
    baseRevision: string
    baseBranch: string
    paths: Array<{ path: string; oldPath?: string; status: string }>
  }
) {
  const sourceRef = [
    'github-pr',
    runId,
    repositoryId,
    encodeURIComponent(observation.headBranch),
    observation.headRevision,
    encodeURIComponent(observation.baseBranch),
    observation.baseRevision,
  ].join(':')
  const now = BigInt(nowUnixSeconds())
  await repository.withTransaction(async (tx) => {
    await repository.lockReconcileRun(tx, tenantId, runId)
    const existing = await repository.findTransactionRepositoryChange(
      tx,
      tenantId,
      sourceRef
    )
    if (existing) {
      await repository.confirmRepositoryChangeObservation(tx, existing.id, now)
      return
    }
    await repository.createRepositoryChangeWithPaths(
      tx,
      {
        id: generateId('repositoryChange'),
        tenantId,
        repositoryId,
        runId,
        source: 'github-pr',
        sourceRef,
        headRevision: observation.headRevision,
        baseRevision: observation.baseRevision,
        observedAt: now,
      },
      observation.paths.map((path) => ({
        id: generateId('repositoryChangedPath'),
        tenantId,
        repositoryId,
        path: path.path,
        oldPath: path.oldPath ?? null,
        status: path.status,
        observedAt: now,
      }))
    )
  })
}

export function lockRunForReconcile(
  tx: Prisma.TransactionClient,
  tenantId: string,
  runId: string
) {
  return repository.lockReconcileRun(tx, tenantId, runId)
}

export function recordRunDocsOutcome(
  tx: Prisma.TransactionClient,
  runId: string,
  input: {
    docsStatus: string
    docsNote: string | null
    publicContractChanged: boolean
    headRevision: string | null
    reconciledAt: bigint
    reconciledByExecutionId: string | null
    reconciliationSourceRef: string
    documentationEvidence: Array<{
      docsRevisionId: string
      pageId: string
      entityId?: string
      obligationId?: string
    }>
    updatedAt: bigint
  }
) {
  return repository.updateRunDocs(tx, runId, input)
}

export function runInTransaction<T>(
  fn: (tx: Prisma.TransactionClient) => Promise<T>
) {
  return repository.withTransaction(fn)
}

export function findTransactionRepositoryChange(
  tx: Prisma.TransactionClient,
  tenantId: string,
  sourceRef: string
) {
  return repository.findTransactionRepositoryChange(tx, tenantId, sourceRef)
}

export function listRepositoryChangesBySourceRefs(
  tenantId: string,
  sourceRefs: string[]
) {
  return repository.listRepositoryChangesBySourceRefs(tenantId, sourceRefs)
}

export function confirmRepositoryChangeObservation(
  tx: Prisma.TransactionClient,
  id: string,
  observedAt: bigint
) {
  return repository.confirmRepositoryChangeObservation(tx, id, observedAt)
}

export function createRepositoryChangeWithPaths(
  tx: Prisma.TransactionClient,
  change: Prisma.RepositoryChangeUncheckedCreateInput,
  paths: Array<
    Omit<Prisma.RepositoryChangedPathUncheckedCreateInput, 'changeId'>
  >
) {
  return repository.createRepositoryChangeWithPaths(tx, change, paths)
}

export function replaceRepositoryChangePaths(
  tx: Prisma.TransactionClient,
  id: string,
  changeUpdate: {
    baseRevision?: string | null
    observedAt: bigint
    truncated: boolean
    repositoryId?: string
    runId?: string
    executionId?: string | null
  },
  paths: Array<
    Omit<Prisma.RepositoryChangedPathUncheckedCreateInput, 'changeId'>
  >
) {
  return repository.replaceRepositoryChangePaths(tx, id, changeUpdate, paths)
}

export type ServiceResult<T> =
  { data: T; error: null } | { data: null; error: ProjectsError }

export function serializeEntityRow(row: repository.EntityRow) {
  return serializeEntity(row)
}

function serializeEntity(row: repository.EntityRow) {
  return {
    object: 'projects.software-entity' as const,
    id: row.id,
    projectId: row.projectId,
    key: row.key,
    name: row.name,
    aliases: row.aliases,
    kind: row.kind,
    profile: row.profile,
    summary: row.summary,
    lifecycle: row.lifecycle,
    docDepth: row.docDepth,
    reviewState: row.reviewState,
    origin: row.origin,
    evidenceSource: row.evidenceSource,
    confidence: row.confidence,
    verificationState: row.verificationState,
    parentEntityId: row.parentEntityId,
    docPageId: row.docPageId,
    attributes: row.attributes,
    clientVisible: row.clientVisible,
    revision: row.revision,
    archivedAt: row.archivedAt === null ? null : Number(row.archivedAt),
    createdAt: Number(row.createdAt),
    updatedAt: Number(row.updatedAt),
  }
}

export type SerializedEntity = ReturnType<typeof serializeEntity>

async function resolveProject(organizationId: string, projectRef: string) {
  const tenant = await tenants.resolveTenant(organizationId)
  if (!tenant)
    return {
      tenantId: null,
      projectId: null,
      error: getError('projects/tenant-not-found'),
    }
  const project = await projects.resolveProject(tenant.id, projectRef)
  if (!project)
    return {
      tenantId: null,
      projectId: null,
      error: getError('projects/project-not-found'),
    }
  const enabled = await repository.moduleEnabled(tenant.id)
  if (!enabled)
    return {
      tenantId: null,
      projectId: null,
      error: getError('projects/software-disabled'),
    }
  return { tenantId: tenant.id, projectId: project.id, error: null }
}

export async function list(
  organizationId: string,
  projectRef: string,
  filters: {
    q?: string
    kind?: string
    reviewState?: string
    parentEntityId?: string | null
    path?: string
    limit?: number
    after?: string
  }
): Promise<
  ServiceResult<{
    object: 'list'
    data: SerializedEntity[]
    has_more: boolean
    total_count: null
    url: string
  }>
> {
  const scope = await resolveProject(organizationId, projectRef)
  if (scope.error || !scope.tenantId || !scope.projectId)
    return {
      data: null,
      error: scope.error ?? getError('projects/project-not-found'),
    }
  const limit = Math.min(Math.max(filters.limit ?? 25, 1), 50)
  let path: string | undefined
  if (filters.path) {
    try {
      path = normalizeRepositoryPath(filters.path)
    } catch {
      return {
        data: null,
        error: getError('projects/software-binding-invalid'),
      }
    }
  }
  const rows = await repository.list(scope.tenantId, scope.projectId, {
    ...filters,
    path,
    limit,
  })
  return {
    data: {
      object: 'list',
      data: rows.slice(0, limit).map(serializeEntity),
      has_more: rows.length > limit,
      total_count: null,
      url: `/v1/organizations/${encodeURIComponent(organizationId)}/projects/${encodeURIComponent(scope.projectId)}/software-entities`,
    },
    error: null,
  }
}

export async function get(
  organizationId: string,
  projectRef: string,
  entityRef: string
): Promise<ServiceResult<SerializedEntity>> {
  const scope = await resolveProject(organizationId, projectRef)
  if (scope.error || !scope.tenantId || !scope.projectId)
    return {
      data: null,
      error: scope.error ?? getError('projects/project-not-found'),
    }
  const row = entityRef.startsWith('swent_')
    ? await repository.getById(scope.tenantId, scope.projectId, entityRef)
    : await repository.getByKey(scope.tenantId, scope.projectId, entityRef)
  if (!row)
    return { data: null, error: getError('projects/software-entity-not-found') }
  return { data: serializeEntity(row), error: null }
}

export async function upsert(
  organizationId: string,
  projectRef: string,
  input: SoftwareEntityInput
): Promise<ServiceResult<SerializedEntity>> {
  const scope = await resolveProject(organizationId, projectRef)
  if (scope.error || !scope.tenantId || !scope.projectId)
    return {
      data: null,
      error: scope.error ?? getError('projects/project-not-found'),
    }

  const attributes = (input.attributes ?? undefined) as
    Prisma.InputJsonValue | undefined
  if (
    input.docPageId &&
    !(await repository.subjectBelongsToProject(
      scope.tenantId,
      scope.projectId,
      'docs-page',
      input.docPageId
    ))
  )
    return { data: null, error: getError('projects/software-entity-not-found') }

  if (input.parentEntityId) {
    const parent = await repository.getById(
      scope.tenantId,
      scope.projectId,
      input.parentEntityId
    )
    if (!parent)
      return {
        data: null,
        error: getError('projects/software-entity-not-found'),
      }
  }

  const now = toDbUnixSeconds(nowUnixSeconds())
  const existing = await repository.getByKey(
    scope.tenantId,
    scope.projectId,
    input.key
  )
  if (existing) {
    if (!input.expectedRevision || input.expectedRevision !== existing.revision)
      return {
        data: null,
        error: getError('projects/software-entity-conflict'),
      }
    let ancestorId = input.parentEntityId
    while (ancestorId) {
      if (ancestorId === existing.id)
        return {
          data: null,
          error: getError('projects/software-entity-conflict'),
        }
      const ancestor = await repository.getById(
        scope.tenantId,
        scope.projectId,
        ancestorId
      )
      ancestorId = ancestor?.parentEntityId ?? null
    }
    const updated = await repository.update(
      scope.tenantId,
      scope.projectId,
      existing.id,
      input.expectedRevision,
      {
        name: input.name,
        aliases: input.aliases,
        kind: input.kind,
        profile: input.profile,
        summary: input.summary ?? null,
        lifecycle: input.lifecycle,
        evidenceSource: input.evidenceSource,
        confidence: input.confidence,
        verificationState: input.verificationState,
        parentEntityId: input.parentEntityId ?? null,
        docPageId: input.docPageId ?? null,
        attributes,
        clientVisible: input.clientVisible,
        updatedAt: now,
      }
    )
    if (!updated)
      return {
        data: null,
        error: getError('projects/software-entity-conflict'),
      }
    return { data: serializeEntity(updated), error: null }
  }

  if (input.expectedRevision)
    return { data: null, error: getError('projects/software-entity-conflict') }

  try {
    const created = await repository.create({
      id: generateId('softwareEntity'),
      tenantId: scope.tenantId,
      projectId: scope.projectId,
      key: input.key,
      name: input.name,
      aliases: input.aliases,
      kind: input.kind,
      profile: input.profile,
      summary: input.summary ?? null,
      lifecycle: input.lifecycle,
      docDepth: 'stub',
      reviewState:
        input.confidence === 'low' && input.evidenceSource !== 'human'
          ? 'proposed'
          : (input.reviewState ?? 'proposed'),
      origin: 'agent',
      evidenceSource: input.evidenceSource,
      confidence: input.confidence,
      verificationState: input.verificationState,
      parentEntityId: input.parentEntityId ?? null,
      docPageId: input.docPageId ?? null,
      attributes,
      clientVisible: input.clientVisible,
      revision: 1,
      createdAt: now,
      updatedAt: now,
    })
    getLogger('software').info(
      {
        projectId: scope.projectId,
        entityId: created.id,
        confidence: created.confidence,
        reviewState: created.reviewState,
        lowConfidenceEntitiesCreated: created.confidence === 'low' ? 1 : 0,
      },
      'software.entity-created'
    )
    return { data: serializeEntity(created), error: null }
  } catch (error) {
    if (
      typeof error === 'object' &&
      error !== null &&
      'code' in error &&
      error.code === 'P2002'
    )
      return {
        data: null,
        error: getError('projects/software-entity-conflict'),
      }
    throw error
  }
}

/**
 * Callers inside the service (no request) are a service credential with no
 * person behind it. Every HTTP route passes the actor of its request.
 */
const IN_PROCESS_ACTOR: KnowledgeActor = {
  kind: 'service',
  userId: null,
  executionId: null,
  delegatedProjectId: null,
}

export async function detail(
  organizationId: string,
  projectRef: string,
  entityRef: string,
  actor: KnowledgeActor = IN_PROCESS_ACTOR
) {
  const scope = await resolveProject(organizationId, projectRef)
  if (scope.error || !scope.tenantId || !scope.projectId)
    return {
      data: null,
      error: scope.error ?? getError('projects/project-not-found'),
    }
  const found = await get(organizationId, projectRef, entityRef)
  if (found.error) return found
  const entity = found.data
  const [allRelations, links, bindings, docs] = await Promise.all([
    repository.listRelations(scope.tenantId, entity.id),
    repository.listLinks(scope.tenantId, entity.id),
    repository.listBindings(scope.tenantId, scope.projectId, entity.id),
    repository.listEntityDocs(
      scope.tenantId,
      scope.projectId,
      entity.id,
      entity.docPageId
    ),
  ])
  const linkTitles = await repository.resolveLinkTitles(
    scope.tenantId,
    scope.projectId,
    links
  )
  // A relation to an entity of a project the actor cannot read is left out:
  // its project, entity and the fact that it exists stay hidden (D11).
  const hidden = new Set(await hiddenProjectIds(scope.tenantId, actor))
  const relations = allRelations.filter((relation) => {
    const otherProject =
      relation.fromEntityId === entity.id
        ? relation.toEntity.projectId
        : relation.fromEntity.projectId
    return !hidden.has(otherProject)
  })
  const otherProjectIds = new Set(
    relations
      .map((relation) =>
        relation.fromEntityId === entity.id
          ? relation.toEntity.projectId
          : relation.fromEntity.projectId
      )
      .filter((projectId) => projectId !== scope.projectId)
  )
  const tenantId = scope.tenantId
  const otherProjects = new Map(
    await Promise.all(
      [...otherProjectIds].map(async (projectId) => {
        const project = await projects.resolveProject(tenantId, projectId)
        return [
          projectId,
          project
            ? { id: project.id, key: project.key, name: project.name }
            : null,
        ] as const
      })
    )
  )
  if ([...otherProjects.values()].some((project) => project === null))
    return { data: null, error: getError('projects/project-not-found') }
  return {
    data: {
      entity,
      docs: docs.map((page) => ({
        id: page.id,
        key: page.key,
        title: page.title,
      })),
      relations: relations.map((relation) => {
        const relatedEntity =
          relation.fromEntityId === entity.id
            ? relation.toEntity
            : relation.fromEntity
        return {
          id: relation.id,
          fromEntityId: relation.fromEntityId,
          toEntityId: relation.toEntityId,
          type: relation.type,
          note: relation.note,
          relatedEntity: {
            id: relatedEntity.id,
            key: relatedEntity.key,
            name: relatedEntity.name,
          },
          otherProject: otherProjects.get(relatedEntity.projectId) ?? null,
          createdAt: Number(relation.createdAt),
        }
      }),
      links: links.map((link) => ({
        ...link,
        // A link a person created is confirmed; one an agent recorded stays
        // inferred until a person creates or reviews it.
        verificationState:
          link.createdByUserId !== null && link.createdByExecutionId === null
            ? ('confirmed' as const)
            : ('inferred' as const),
        title: linkTitles.get(`${link.subjectType}:${link.subjectId}`) ?? null,
        createdAt: Number(link.createdAt),
      })),
      bindings: bindings.map((link) => ({
        ...link,
        source:
          link.binding.repository &&
          (link.binding.kind === 'path' || link.binding.kind === 'symbol')
            ? resolveSourceTarget({
                repositoryUrl: link.binding.repository.url,
                providerKey: link.binding.repository.providerKey,
                defaultBranch: link.binding.repository.defaultBranch,
                path: link.binding.locator,
                observedRevision: link.observedRevision,
                startLine: link.rangeStart,
                endLine: link.rangeEnd,
              })
            : null,
        verifiedAt: link.verifiedAt === null ? null : Number(link.verifiedAt),
        createdAt: Number(link.createdAt),
        updatedAt: Number(link.updatedAt),
        binding: {
          id: link.binding.id,
          repositoryId: link.binding.repositoryId,
          kind: link.binding.kind,
          locator: link.binding.locator,
          symbolName: link.binding.symbolName,
          symbolKind: link.binding.symbolKind,
          language: link.binding.language,
          createdAt: Number(link.binding.createdAt),
        },
      })),
    },
    error: null,
  }
}

export async function review(
  organizationId: string,
  projectRef: string,
  entityRef: string,
  input: SoftwareReviewInput
): Promise<ServiceResult<SerializedEntity>> {
  const scope = await resolveProject(organizationId, projectRef)
  if (scope.error || !scope.tenantId || !scope.projectId)
    return {
      data: null,
      error: scope.error ?? getError('projects/project-not-found'),
    }
  const entity = entityRef.startsWith('swent_')
    ? await repository.getById(scope.tenantId, scope.projectId, entityRef)
    : await repository.getByKey(scope.tenantId, scope.projectId, entityRef)
  if (!entity)
    return { data: null, error: getError('projects/software-entity-not-found') }
  if (entity.revision !== input.expectedRevision)
    return { data: null, error: getError('projects/software-entity-conflict') }
  const nameChanged = input.name && input.name !== entity.name
  const updated = await repository.acceptOrRename(
    scope.tenantId,
    scope.projectId,
    entity.id,
    input.expectedRevision,
    {
      ...(nameChanged
        ? {
            name: input.name,
            aliases: [...new Set([...entity.aliases, entity.name])].slice(
              0,
              20
            ),
          }
        : {}),
      ...(input.accept ? { reviewState: 'accepted' } : {}),
      updatedAt: toDbUnixSeconds(nowUnixSeconds()),
    }
  )
  if (!updated)
    return { data: null, error: getError('projects/software-entity-conflict') }
  return { data: serializeEntity(updated), error: null }
}

export async function reviewBinding(
  organizationId: string,
  projectRef: string,
  entityRef: string,
  linkId: string,
  input: SoftwareBindingReviewInput
) {
  const scope = await resolveProject(organizationId, projectRef)
  if (scope.error || !scope.tenantId || !scope.projectId)
    return {
      data: null,
      error: scope.error ?? getError('projects/project-not-found'),
    }
  const entity = entityRef.startsWith('swent_')
    ? await repository.getById(scope.tenantId, scope.projectId, entityRef)
    : await repository.getByKey(scope.tenantId, scope.projectId, entityRef)
  if (!entity)
    return { data: null, error: getError('projects/software-entity-not-found') }
  const link = await repository.getBindingLink(
    scope.tenantId,
    scope.projectId,
    entity.id,
    linkId
  )
  if (!link)
    return { data: null, error: getError('projects/software-binding-invalid') }
  const now = toDbUnixSeconds(nowUnixSeconds())
  if (input.action === 'retarget') {
    let locator: string
    try {
      locator = normalizeRepositoryPath(input.locator ?? '')
    } catch {
      return {
        data: null,
        error: getError('projects/software-binding-invalid'),
      }
    }
    const updated = await retargetPathBinding({
      tenantId: scope.tenantId,
      projectId: scope.projectId,
      entityId: entity.id,
      linkId: link.id,
      locator,
      now,
    })
    if (!updated)
      return {
        data: null,
        error: getError('projects/software-binding-invalid'),
      }
    return {
      data: {
        id: updated.id,
        freshness: updated.freshness,
        verifiedAt: null,
        verifiedByKind: null,
      },
      error: null,
    }
  }
  const updated = await repository.updateBindingLink(
    link.id,
    input.action === 'mark-current'
      ? {
          observedRevision: input.observedRevision,
          verifiedAt: now,
          verifiedByKind: 'human',
          verifiedByUserId: input.userId ?? null,
          verifiedByExecutionId: null,
          freshness: 'current',
          freshnessReason: null,
          freshnessRunId: null,
          suggestedNewLocator: null,
          updatedAt: now,
        }
      : {
          freshness: 'needs-review',
          freshnessReason: input.reason || 'flagged',
          updatedAt: now,
        }
  )
  return {
    data: {
      id: updated.id,
      freshness: updated.freshness,
      verifiedAt:
        updated.verifiedAt === null ? null : Number(updated.verifiedAt),
      verifiedByKind: updated.verifiedByKind,
    },
    error: null,
  }
}

export async function relate(
  organizationId: string,
  projectRef: string,
  entityRef: string,
  input: SoftwareRelationInput,
  actor: KnowledgeActor = IN_PROCESS_ACTOR
) {
  const scope = await resolveProject(organizationId, projectRef)
  if (scope.error || !scope.tenantId || !scope.projectId)
    return {
      data: null,
      error: scope.error ?? getError('projects/project-not-found'),
    }
  const from = await repository.getById(
    scope.tenantId,
    scope.projectId,
    entityRef
  )
  // Linking into another project needs write access there: a hidden private
  // project reads as "not found", a viewer is refused.
  let targetScope = scope
  if (input.toProject !== undefined) {
    const target = await resolveProjectScope(
      organizationId,
      input.toProject,
      actor,
      'write'
    )
    if (target.error) return { data: null, error: target.error }
    targetScope = {
      ...scope,
      tenantId: target.scope.tenantId,
      projectId: target.scope.projectId,
    }
  }
  if (targetScope.error || !targetScope.tenantId || !targetScope.projectId)
    return {
      data: null,
      error: targetScope.error ?? getError('projects/project-not-found'),
    }
  const to = await repository.getById(
    targetScope.tenantId,
    targetScope.projectId,
    input.toEntityId
  )
  if (!from || !to || from.id === to.id)
    return { data: null, error: getError('projects/software-entity-not-found') }
  if (!relationKindsAllowed(input.type, from.kind, to.kind)) {
    const pair =
      CONTRACT_RELATION_KIND_PAIRS[
        input.type as keyof typeof CONTRACT_RELATION_KIND_PAIRS
      ]
    return {
      data: null,
      error: getError('projects/software-relation-kinds-invalid', {
        params: {
          type: input.type,
          fromKind: from.kind,
          toKind: to.kind,
          allowed: `${pair.from.join(' or ')} to ${pair.to.join(' or ')}`,
        },
      }),
    }
  }
  const relation = await repository.createRelation({
    id: generateId('softwareEntityRelation'),
    tenantId: scope.tenantId,
    fromEntityId: from.id,
    toEntityId: to.id,
    type: input.type,
    confidence: input.confidence ?? 'confirmed',
    note: input.note ?? null,
    createdAt: toDbUnixSeconds(nowUnixSeconds()),
  })
  return {
    data: { ...relation, createdAt: Number(relation.createdAt) },
    error: null,
  }
}

export async function removeRelation(
  organizationId: string,
  projectRef: string,
  entityRef: string,
  relationId: string
) {
  const scope = await resolveProject(organizationId, projectRef)
  if (scope.error || !scope.tenantId || !scope.projectId)
    return {
      data: null,
      error: scope.error ?? getError('projects/project-not-found'),
    }
  const from = await repository.getById(
    scope.tenantId,
    scope.projectId,
    entityRef
  )
  if (!from)
    return { data: null, error: getError('projects/software-entity-not-found') }
  const result = await repository.removeRelation(
    scope.tenantId,
    scope.projectId,
    from.id,
    relationId
  )
  if (result.count === 0)
    return { data: null, error: getError('projects/software-entity-not-found') }
  return { data: { id: relationId }, error: null }
}

export async function addBinding(
  organizationId: string,
  projectRef: string,
  entityRef: string,
  input: SoftwareBindingInput
) {
  const scope = await resolveProject(organizationId, projectRef)
  if (scope.error || !scope.tenantId || !scope.projectId)
    return {
      data: null,
      error: scope.error ?? getError('projects/project-not-found'),
    }
  const entity = await repository.getById(
    scope.tenantId,
    scope.projectId,
    entityRef
  )
  if (!entity)
    return { data: null, error: getError('projects/software-entity-not-found') }
  let locator = input.locator
  if (input.kind === 'path' || input.kind === 'symbol') {
    try {
      locator = normalizeRepositoryPath(locator)
    } catch {
      return {
        data: null,
        error: getError('projects/software-binding-invalid'),
      }
    }
  }
  if (input.repositoryId) {
    const linked = await delivery.listProjectRepositories(
      organizationId,
      scope.projectId
    )
    if (
      linked.error ||
      !linked.data.some((item) => item.repositoryId === input.repositoryId)
    )
      return {
        data: null,
        error: getError('projects/project-repository-not-found'),
      }
  }
  const owner = input.owner
    ? await repository.resolveBindingOwner(
        scope.tenantId,
        scope.projectId,
        entity.id,
        input.owner
      )
    : { type: 'software-entity' as const, id: entity.id }
  if (!owner)
    return {
      data: null,
      error: getError('projects/software-binding-invalid'),
    }
  const now = toDbUnixSeconds(nowUnixSeconds())
  const identityKey = bindingIdentityKey(
    scope.projectId,
    input.repositoryId ?? null,
    input.kind,
    locator,
    input.symbolName ?? null
  )
  const binding = await repository.upsertBinding({
    id: generateId('softwareBinding'),
    tenantId: scope.tenantId,
    repositoryId: input.repositoryId ?? null,
    kind: input.kind,
    locator,
    identityKey,
    symbolName: input.symbolName ?? null,
    symbolKind: input.symbolKind ?? null,
    language: input.language ?? null,
    createdAt: now,
  })
  const link = await repository.createBindingLink({
    id: generateId('softwareBindingLink'),
    tenantId: scope.tenantId,
    projectId: scope.projectId,
    bindingId: binding.id,
    ownerType: owner.type,
    ownerId: owner.id,
    role: input.role,
    label: input.label ?? null,
    rangeStart: input.rangeStart ?? null,
    rangeEnd: input.rangeEnd ?? null,
    evidenceSource: input.evidenceSource,
    confidence: input.confidence,
    verificationState: input.verificationState,
    observedRevision: input.observedRevision ?? null,
    observedContentHash: input.observedContentHash ?? null,
    freshness: 'unverified',
    createdAt: now,
    updatedAt: now,
  })
  return {
    data: {
      ...link,
      createdAt: Number(link.createdAt),
      updatedAt: Number(link.updatedAt),
    },
    error: null,
  }
}

export async function linkWork(
  organizationId: string,
  projectRef: string,
  entityRef: string,
  input: SoftwareWorkLinkInput
) {
  const scope = await resolveProject(organizationId, projectRef)
  if (scope.error || !scope.tenantId || !scope.projectId)
    return {
      data: null,
      error: scope.error ?? getError('projects/project-not-found'),
    }
  const entity = await repository.getById(
    scope.tenantId,
    scope.projectId,
    entityRef
  )
  if (!entity)
    return { data: null, error: getError('projects/software-entity-not-found') }
  const subjectExists = await repository.subjectBelongsToProject(
    scope.tenantId,
    scope.projectId,
    input.subjectType,
    input.subjectId
  )
  if (!subjectExists)
    return { data: null, error: getError('projects/software-entity-not-found') }
  const link = await repository.createLink({
    id: generateId('softwareEntityLink'),
    tenantId: scope.tenantId,
    entityId: entity.id,
    subjectType: input.subjectType,
    subjectId: input.subjectId,
    relation: input.relation,
    createdAt: toDbUnixSeconds(nowUnixSeconds()),
  })
  return { data: { ...link, createdAt: Number(link.createdAt) }, error: null }
}

/** Whether the Software module is enabled for this tenant. */
export function softwareModuleEnabled(tenantId: string): Promise<boolean> {
  return repository.moduleEnabled(tenantId)
}
