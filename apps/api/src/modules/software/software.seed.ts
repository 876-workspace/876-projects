import type {
  DocsProjectType,
  SoftwareSeedInput,
  SoftwareSeedRoot,
} from '@876/projects/contracts'
import {
  normalizeRepositoryPath,
  SOFTWARE_CONTAINER_SHAPE,
  softwareSeedResultSchema,
} from '@876/projects/contracts'

import { getError, type ProjectsError } from '../../http/errors.js'
import { generateId } from '../../platform/ids.js'
import { nowUnixSeconds, toDbUnixSeconds } from '../../platform/timestamps.js'

import * as delivery from '../delivery/index.js'
import * as projects from '../projects/index.js'
import * as tenants from '../tenants/index.js'
import * as repository from './software.repository.js'
import { bindingIdentityKey } from './software.binding-identity.js'

export type ServiceResult<T> =
  { data: T; error: null } | { data: null; error: ProjectsError }

/**
 * M7 structural seed: turn bounded structural evidence (app/package/service
 * roots observed in a repository) into proposed entity stubs with root
 * source bindings. Never overwrites: re-running the same seed reports
 * existing entities, and agents confirm or rename through entity review.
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

function seedKey(rootKind: SoftwareSeedRoot['rootKind'], locator: string) {
  const raw = `seed-${rootKind}-${locator}`
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
  return raw.slice(0, 100)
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
  input: SoftwareSeedInput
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

  const prepared: Array<{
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
  for (const root of input.roots) {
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
    prepared.push({ root, locator, key })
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
        reviewState: 'proposed',
        origin: 'seed',
        evidenceSource: 'repository',
        confidence: 'medium',
        verificationState: 'inferred',
        parentEntityId: null,
        docPageId: null,
        attributes: undefined,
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

  const created: ReturnType<typeof serializeEntity>[] = []
  const existing: ReturnType<typeof serializeEntity>[] = []
  const skipped: { path: string; reason: string }[] = []
  let bindingsEnsured = 0
  for (const { root, locator, key } of prepared) {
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
    const entity =
      found ??
      (await repository.create({
        id: generateId('softwareEntity'),
        tenantId: tenant.id,
        projectId: project.id,
        key,
        name: root.name,
        aliases: [],
        kind: root.kind ?? shape.kind,
        profile: root.profile ?? shape.profile,
        summary: `Structural seed of the ${root.rootKind} root ${locator}.`,
        lifecycle: 'active',
        docDepth: 'stub',
        reviewState: 'proposed',
        origin: 'seed',
        evidenceSource: 'repository',
        confidence: 'medium',
        verificationState: 'inferred',
        parentEntityId: application.id,
        docPageId: null,
        attributes: undefined,
        clientVisible: false,
        revision: 1,
        createdAt: now,
        updatedAt: now,
      }))
    if (found) existing.push(serializeEntity(entity))
    else created.push(serializeEntity(entity))

    const identityKey = bindingIdentityKey(
      project.id,
      input.repositoryId ?? null,
      'path',
      locator
    )
    const binding = await repository.upsertBinding({
      id: generateId('softwareBinding'),
      tenantId: tenant.id,
      repositoryId: input.repositoryId ?? null,
      kind: 'path',
      locator,
      identityKey,
      symbolName: null,
      symbolKind: null,
      language: null,
      createdAt: now,
    })
    await repository.createBindingLink({
      id: generateId('softwareBindingLink'),
      tenantId: tenant.id,
      projectId: project.id,
      bindingId: binding.id,
      ownerType: 'software-entity',
      ownerId: entity.id,
      role: 'implementation',
      label: `root:${root.rootKind}`,
      rangeStart: null,
      rangeEnd: null,
      evidenceSource: 'repository',
      confidence: 'medium',
      verificationState: 'inferred',
      observedRevision: null,
      observedContentHash: null,
      freshness: 'unverified',
      createdAt: now,
      updatedAt: now,
    })
    bindingsEnsured += 1
  }

  const parsed = softwareSeedResultSchema.safeParse({
    object: 'projects.software-seed',
    application: serializeEntity(application),
    created,
    existing,
    skipped,
    bindingsEnsured,
  })
  if (!parsed.success)
    return { data: null, error: getError('projects/internal-error') }
  return { data: parsed.data, error: null }
}
