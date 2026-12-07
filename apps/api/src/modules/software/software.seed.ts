import type {
  DocsProjectType,
  SoftwareCatalogEntityInput,
  SoftwareSeedInput,
  SoftwareSeedRoot,
} from '@876/projects/contracts'
import {
  normalizeRepositoryPath,
  SOFTWARE_CONTAINER_SHAPE,
  softwareSeedResultSchema,
} from '@876/projects/contracts'

import type { Prisma } from '../../db/generated/prisma/client.js'
import { getError, type ProjectsError } from '../../http/errors.js'
import { generateId } from '../../platform/ids.js'
import { nowUnixSeconds, toDbUnixSeconds } from '../../platform/timestamps.js'

import * as delivery from '../delivery/index.js'
import * as projects from '../projects/index.js'
import * as tenants from '../tenants/index.js'
import type { KnowledgeActor } from './knowledge.actor.js'
import { bindingIdentityKey } from './software.binding-identity.js'
import * as repository from './software.repository.js'
import { systemMap } from './software.system-map.js'

export type ServiceResult<T> =
  { data: T; error: null } | { data: null; error: ProjectsError }

/**
 * Structural seed & deterministic catalog discovery (D16): turn bounded
 * repository observations (workspace roots, Express routes, Prisma models,
 * jobs, Next.js routes, modules.ts catalogs and import dependencies) into
 * confirmed entities, source bindings carrying commit and path, and relations.
 * Never overwrites a person's wording; a removed source marks the entity
 * missing when `complete: true`.
 */
const ROOT_CONTAINER_TYPES: Record<
  SoftwareSeedRoot['rootKind'],
  DocsProjectType
> = {
  app: 'web-app',
  package: 'library-sdk',
  service: 'service-api',
  api: 'service-api',
  sdk: 'library-sdk',
}

const MAX_ROOT_DEPTH = 8
const MAX_ENTITY_SCAN = 1000

function seedKey(rootKind: SoftwareSeedRoot['rootKind'], locator: string) {
  const raw = `seed-${rootKind}-${locator}`
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
  return raw.slice(0, 100)
}

function asRecord(value: unknown): Record<string, unknown> {
  return value && typeof value === 'object' && !Array.isArray(value)
    ? { ...(value as Record<string, unknown>) }
    : {}
}

type CatalogDiscoveryMeta = {
  state: 'current' | 'missing'
  path: string
  commit: string | null
  sourceKind: string
  repositoryId: string | null
  missingAtCommit?: string | null
}

function readCatalogDiscoveryMeta(
  row: repository.EntityRow
): CatalogDiscoveryMeta | null {
  const attrs = asRecord(row.attributes)
  const raw = attrs.catalogDiscovery
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null
  const record = raw as Record<string, unknown>
  if (typeof record.path !== 'string') return null
  return {
    state: record.state === 'missing' ? 'missing' : 'current',
    path: record.path,
    commit: typeof record.commit === 'string' ? record.commit : null,
    sourceKind:
      typeof record.sourceKind === 'string' ? record.sourceKind : 'workspace-package',
    repositoryId:
      typeof record.repositoryId === 'string' ? record.repositoryId : null,
    missingAtCommit:
      typeof record.missingAtCommit === 'string'
        ? record.missingAtCommit
        : null,
  }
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

export async function seedStructuralMap(
  organizationId: string,
  projectRef: string,
  input: SoftwareSeedInput,
  actor?: KnowledgeActor
) {
  const tenant = await tenants.resolveTenant(organizationId)
  if (!tenant)
    return { data: null, error: getError('projects/tenant-not-found') }
  const project = await projects.resolveProject(tenant.id, projectRef)
  if (!project)
    return { data: null, error: getError('projects/project-not-found') }
  const enabled = await repository.moduleEnabled(tenant.id)
  if (!enabled)
    return { data: null, error: getError('projects/software-disabled') }

  if (input.repositoryId) {
    const linked = await delivery.listProjectRepositories(
      organizationId,
      project.id
    )
    if (linked.error) return { data: null, error: linked.error }
    if (!linked.data.some((item) => item.repositoryId === input.repositoryId))
      return {
        data: null,
        error: getError('projects/project-repository-not-found'),
      }
  }

  const catalogMode = Boolean(
    input.commit ||
      (input.entities && input.entities.length > 0) ||
      (input.relations && input.relations.length > 0) ||
      input.complete
  )
  const commit = input.commit ?? null
  const repoId = input.repositoryId ?? null

  const preparedRoots: Array<{
    root: SoftwareSeedRoot
    locator: string
    key: string
  }> = []
  let applicationPath: string | undefined
  if (input.application.path !== undefined) {
    try {
      applicationPath = normalizeRepositoryPath(input.application.path.trim())
    } catch {
      return {
        data: null,
        error: getError('projects/invalid-request', {
          param: 'application.path',
        }),
      }
    }
  }
  const seenPaths = new Set<string>()
  const seenKeys = new Map<string, string>()
  for (const root of input.roots ?? []) {
    let locator: string
    try {
      locator = normalizeRepositoryPath(root.path.trim())
    } catch {
      return {
        data: null,
        error: getError('projects/invalid-request', {
          param: 'roots.path',
          description: `Root path "${root.path}" is not a repository-relative directory.`,
        }),
      }
    }
    if (locator.split('/').length > MAX_ROOT_DEPTH)
      return {
        data: null,
        error: getError('projects/invalid-request', {
          param: 'roots.path',
          description: `Root path "${locator}" exceeds the ${MAX_ROOT_DEPTH}-segment structural bound.`,
        }),
      }
    if (seenPaths.has(locator))
      return {
        data: null,
        error: getError('projects/invalid-request', {
          param: 'roots.path',
          description: `Root path "${locator}" is listed twice.`,
        }),
      }
    seenPaths.add(locator)
    const key = seedKey(root.rootKind, locator)
    const collision = seenKeys.get(key)
    if (collision)
      return {
        data: null,
        error: getError('projects/invalid-request', {
          param: 'roots.path',
          description: `Root paths "${collision}" and "${locator}" derive the same entity key "${key}".`,
        }),
      }
    if (key === input.application.key)
      return {
        data: null,
        error: getError('projects/invalid-request', {
          param: 'application.key',
          description: `Root path "${locator}" collides with the application key.`,
        }),
      }
    seenKeys.set(key, locator)
    preparedRoots.push({ root, locator, key })
  }

  const preparedEntities: Array<{
    item: SoftwareCatalogEntityInput
    locator: string
    bindingLocator: string
  }> = []
  for (const item of input.entities ?? []) {
    let locator: string
    try {
      locator = normalizeRepositoryPath(item.path.trim())
    } catch {
      return {
        data: null,
        error: getError('projects/invalid-request', {
          param: 'entities.path',
          description: `Entity path "${item.path}" is not a repository-relative path.`,
        }),
      }
    }
    const rawBindingLocator = item.bindingLocator?.trim() || locator
    const bindingKind = item.bindingKind ?? 'path'
    let bindingLocator = rawBindingLocator
    if (bindingKind === 'path' || bindingKind === 'symbol') {
      try {
        bindingLocator = normalizeRepositoryPath(rawBindingLocator)
      } catch {
        return {
          data: null,
          error: getError('projects/invalid-request', {
            param: 'entities.bindingLocator',
            description: `Binding path "${rawBindingLocator}" is not a repository-relative path.`,
          }),
        }
      }
    }
    if (item.key === input.application.key) {
      return {
        data: null,
        error: getError('projects/invalid-request', {
          param: 'entities.key',
          description: `Entity key "${item.key}" collides with the application key.`,
        }),
      }
    }
    if (seenKeys.has(item.key)) {
      return {
        data: null,
        error: getError('projects/invalid-request', {
          param: 'entities.key',
          description: `Entity key "${item.key}" is listed twice.`,
        }),
      }
    }
    seenKeys.set(item.key, locator)
    preparedEntities.push({ item, locator, bindingLocator })
  }

  const now = toDbUnixSeconds(nowUnixSeconds())
  let application = await repository.getByKey(
    tenant.id,
    project.id,
    input.application.key
  )
  if (!application) {
    try {
      application = await repository.create({
        id: generateId('softwareEntity'),
        tenantId: tenant.id,
        projectId: project.id,
        key: input.application.key,
        name: input.application.name,
        aliases: [],
        kind: 'application',
        profile: 'generic',
        summary: null,
        lifecycle: 'active',
        docDepth: 'stub',
        reviewState: catalogMode ? 'accepted' : 'proposed',
        origin: 'seed',
        evidenceSource: 'repository',
        confidence: catalogMode ? 'high' : 'medium',
        verificationState: catalogMode ? 'confirmed' : 'inferred',
        parentEntityId: null,
        docPageId: null,
        attributes: catalogMode
          ? ({
              catalogDiscovery: {
                state: 'current',
                path: applicationPath ?? 'package.json',
                commit,
                sourceKind: 'workspace-package',
                repositoryId: repoId,
              },
            } as Prisma.InputJsonValue)
          : undefined,
        clientVisible: false,
        revision: 1,
        createdAt: now,
        updatedAt: now,
      })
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
  } else if (application.kind !== 'application') {
    return {
      data: null,
      error: getError('projects/software-entity-conflict', {
        description: `Key "${input.application.key}" already names a ${application.kind}.`,
      }),
    }
  }

  const entityByKey = new Map<string, repository.EntityRow>([
    [application.key, application],
  ])
  const discoveredKeys = new Set<string>([application.key])
  const created: ReturnType<typeof serializeEntity>[] = []
  const existing: ReturnType<typeof serializeEntity>[] = []
  const skipped: { path: string; reason: string }[] = []
  let bindingsEnsured = 0

  async function ensureBinding(params: {
    entityId: string
    kind: string
    locator: string
    role: string
    label: string
    symbolName?: string | null
  }) {
    const identityKey = bindingIdentityKey(
      project!.id,
      repoId,
      params.kind,
      params.locator,
      params.symbolName ?? null
    )
    const binding = await repository.upsertBinding({
      id: generateId('softwareBinding'),
      tenantId: tenant!.id,
      repositoryId: repoId,
      kind: params.kind,
      locator: params.locator,
      identityKey,
      symbolName: params.symbolName ?? null,
      symbolKind: null,
      language: null,
      createdAt: now,
    })
    await repository.createBindingLink({
      id: generateId('softwareBindingLink'),
      tenantId: tenant!.id,
      projectId: project!.id,
      bindingId: binding.id,
      ownerType: 'software-entity',
      ownerId: params.entityId,
      role: params.role,
      label: params.label,
      rangeStart: null,
      rangeEnd: null,
      evidenceSource: 'repository',
      confidence: catalogMode ? 'high' : 'medium',
      verificationState: catalogMode ? 'confirmed' : 'inferred',
      observedRevision: commit,
      observedContentHash: null,
      freshness: catalogMode && commit ? 'current' : 'unverified',
      freshnessReason: null,
      createdAt: now,
      updatedAt: now,
    })
    bindingsEnsured += 1
  }

  // Never overwrite a person's wording (name or summary) on existing entities.
  async function refreshDiscoveredMetadata(
    found: repository.EntityRow,
    locator: string,
    sourceKind: string,
    extraAttributes?: Record<string, unknown> | null
  ): Promise<repository.EntityRow> {
    if (!catalogMode) return found
    const prevAttrs = asRecord(found.attributes)
    const nextAttrs: Record<string, unknown> = {
      ...prevAttrs,
      ...(extraAttributes ?? {}),
      catalogDiscovery: {
        state: 'current',
        path: locator,
        commit,
        sourceKind,
        repositoryId: repoId,
      },
    }
    const restoredLifecycle =
      found.lifecycle === 'removed' ? 'active' : found.lifecycle
    const updated = await repository.update(
      tenant!.id,
      project!.id,
      found.id,
      found.revision,
      {
        lifecycle: restoredLifecycle,
        verificationState: 'confirmed',
        confidence: 'high',
        attributes: nextAttrs as Prisma.InputJsonValue,
        updatedAt: now,
      }
    )
    return updated ?? found
  }

  for (const { root, locator, key } of preparedRoots) {
    const shape = SOFTWARE_CONTAINER_SHAPE[ROOT_CONTAINER_TYPES[root.rootKind]]
    if ('skip' in shape) {
      skipped.push({ path: locator, reason: shape.skip })
      continue
    }
    const isAnchor =
      root.rootKind === 'app' &&
      applicationPath !== undefined &&
      locator === applicationPath
    const found = isAnchor
      ? application
      : await repository.getByKey(tenant.id, project.id, key)
    const entity = found
      ? await refreshDiscoveredMetadata(found, locator, 'workspace-package')
      : await repository.create({
          id: generateId('softwareEntity'),
          tenantId: tenant.id,
          projectId: project.id,
          key,
          name: root.name,
          aliases: [],
          kind: root.kind ?? shape.kind,
          profile: root.profile ?? shape.profile,
          summary:
            root.rootKind === 'app'
              ? `${root.name} web application.`
              : root.rootKind === 'service'
                ? `${root.name} backend service.`
                : root.rootKind === 'sdk'
                  ? `${root.name} SDK package.`
                  : root.rootKind === 'package'
                    ? `${root.name} shared package.`
                    : `${root.name} workspace component.`,
          lifecycle: 'active',
          docDepth: 'stub',
          reviewState: catalogMode ? 'accepted' : 'proposed',
          origin: 'seed',
          evidenceSource: 'repository',
          confidence: catalogMode ? 'high' : 'medium',
          verificationState: catalogMode ? 'confirmed' : 'inferred',
          parentEntityId: application.id,
          docPageId: null,
          attributes: catalogMode
            ? ({
                catalogDiscovery: {
                  state: 'current',
                  path: locator,
                  commit,
                  sourceKind: 'workspace-package',
                  repositoryId: repoId,
                },
              } as Prisma.InputJsonValue)
            : undefined,
          clientVisible: false,
          revision: 1,
          createdAt: now,
          updatedAt: now,
        })
    entityByKey.set(entity.key, entity)
    discoveredKeys.add(entity.key)
    if (found) existing.push(serializeEntity(entity))
    else created.push(serializeEntity(entity))

    await ensureBinding({
      entityId: entity.id,
      kind: 'path',
      locator,
      role: 'implementation',
      label: `root:${root.rootKind}`,
    })
  }

  for (const { item, locator, bindingLocator } of preparedEntities) {
    const parentRow = item.parentKey
      ? (entityByKey.get(item.parentKey) ??
        (await repository.getByKey(tenant.id, project.id, item.parentKey)))
      : application
    const parentEntityId = parentRow?.id ?? application.id
    const found = await repository.getByKey(tenant.id, project.id, item.key)
    const initialAttrs: Record<string, unknown> = {
      ...(item.attributes ?? {}),
      catalogDiscovery: {
        state: 'current',
        path: locator,
        commit,
        sourceKind: item.sourceKind,
        repositoryId: repoId,
      },
    }
    const entity = found
      ? await refreshDiscoveredMetadata(
          found,
          locator,
          item.sourceKind,
          item.attributes
        )
      : await repository.create({
          id: generateId('softwareEntity'),
          tenantId: tenant.id,
          projectId: project.id,
          key: item.key,
          name: item.name,
          aliases: [],
          kind: item.kind,
          profile: item.profile,
          summary: item.summary ?? null,
          lifecycle: 'active',
          docDepth: 'stub',
          reviewState: 'accepted',
          origin: 'seed',
          evidenceSource: 'repository',
          confidence: 'high',
          verificationState: 'confirmed',
          parentEntityId,
          docPageId: null,
          attributes: initialAttrs as Prisma.InputJsonValue,
          clientVisible: false,
          revision: 1,
          createdAt: now,
          updatedAt: now,
        })
    entityByKey.set(entity.key, entity)
    discoveredKeys.add(entity.key)
    if (found) existing.push(serializeEntity(entity))
    else created.push(serializeEntity(entity))

    await ensureBinding({
      entityId: entity.id,
      kind: item.bindingKind ?? 'path',
      locator: bindingLocator,
      role: item.bindingRole ?? 'implementation',
      label: `catalog:${item.sourceKind}`,
      symbolName: item.symbolName ?? null,
    })
  }

  let relationsEnsured = 0
  for (const relation of input.relations ?? []) {
    const fromEntity =
      entityByKey.get(relation.fromKey) ??
      (await repository.getByKey(tenant.id, project.id, relation.fromKey))
    const toEntity =
      entityByKey.get(relation.toKey) ??
      (await repository.getByKey(tenant.id, project.id, relation.toKey))
    if (!fromEntity || !toEntity || fromEntity.id === toEntity.id) continue
    await repository.createRelation({
      id: generateId('softwareEntityRelation'),
      tenantId: tenant.id,
      fromEntityId: fromEntity.id,
      toEntityId: toEntity.id,
      type: relation.type,
      confidence: 'confirmed',
      note: relation.note ?? null,
      createdAt: now,
    })
    relationsEnsured += 1
  }

  // A removed source marks previously discovered entities in this repository
  // scope as missing while preserving any person's wording, statements and links.
  const missing: ReturnType<typeof serializeEntity>[] = []
  if (input.complete) {
    const allProjectEntities = await repository.listAll(
      tenant.id,
      project.id,
      MAX_ENTITY_SCAN
    )
    for (const candidate of allProjectEntities) {
      if (candidate.id === application.id) continue
      if (discoveredKeys.has(candidate.key)) continue
      const meta = readCatalogDiscoveryMeta(candidate)
      if (!meta && candidate.origin !== 'seed') continue
      if (meta && meta.repositoryId !== repoId) continue
      const prevAttrs = asRecord(candidate.attributes)
      const nextMeta: CatalogDiscoveryMeta = {
        state: 'missing',
        path: meta?.path ?? candidate.key,
        commit: meta?.commit ?? null,
        sourceKind: meta?.sourceKind ?? 'workspace-package',
        repositoryId: meta?.repositoryId ?? repoId,
        missingAtCommit: commit,
      }
      const marked = await repository.update(
        tenant.id,
        project.id,
        candidate.id,
        candidate.revision,
        {
          lifecycle: 'removed',
          attributes: {
            ...prevAttrs,
            catalogDiscovery: nextMeta,
          } as Prisma.InputJsonValue,
          updatedAt: now,
        }
      )
      await repository.markEntityDiscoveryBindingsMissing(
        tenant.id,
        project.id,
        candidate.id,
        repoId,
        now
      )
      if (marked) missing.push(serializeEntity(marked))
    }
  }

  let computedMap: ReturnType<typeof softwareSeedResultSchema.parse>['systemMap']
  if (catalogMode) {
    const mapResult = await systemMap(
      organizationId,
      new Set([project.id]),
      actor
    )
    computedMap = mapResult.data ?? null
  }

  const parsed = softwareSeedResultSchema.safeParse({
    object: 'projects.software-seed',
    application: serializeEntity(application),
    created,
    existing,
    missing,
    skipped,
    bindingsEnsured,
    relationsEnsured,
    ...(computedMap !== undefined ? { systemMap: computedMap } : {}),
  })
  if (!parsed.success)
    return { data: null, error: getError('projects/internal-error') }
  return { data: parsed.data, error: null }
}
