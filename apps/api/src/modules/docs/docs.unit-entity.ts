import type {
  DocsProjectProfile,
  DocsUnitKind,
  SoftwareEntityKind,
  SoftwareProfile,
} from '@876/projects/contracts'
import { DOCS_UNIT_ENTITY_SHAPE } from '@876/projects/contracts'
import type { Prisma } from '../../db/generated/prisma/client.js'
import { generateId } from '../../platform/ids.js'
import { ownerEntitiesForPaths } from './docs.requirements.repository.js'

/** Entity shape for a unit that has no owning entity on the Software map. */
export function entityShapeForUnit(kind: DocsUnitKind): {
  kind: SoftwareEntityKind
  profile: SoftwareProfile
} | null {
  const mapping = DOCS_UNIT_ENTITY_SHAPE[kind]
  return 'creates' in mapping ? mapping.creates : null
}

/** Longest-prefix profile container for a unit key identity, else its directory. */
export function unitContainerPath(
  identity: string,
  profile: DocsProjectProfile | null
): string {
  return (
    profile?.containers
      .filter((c) => c.path === '.' || identity.startsWith(c.path + '/'))
      .sort((a, b) => b.path.length - a.path.length)[0]?.path ??
    (identity.includes('/')
      ? identity.slice(0, identity.lastIndexOf('/'))
      : '.')
  )
}

/**
 * The entity a unit page belongs to: the Software entity that owns its source
 * paths (longest path binding; most-owning entity wins). Only without an owner
 * is an entity created, parented to the entity owning the unit's container.
 */
export async function resolveUnitEntity(
  tx: Prisma.TransactionClient,
  input: {
    tenantId: string
    projectId: string
    now: number
    entityKey: string
    unit: {
      kind: DocsUnitKind
      unitKey: string
      title: string
      confidence: 'observed' | 'inferred'
      sources: readonly { path: string }[]
    }
    profile: DocsProjectProfile | null
    resourceEntityId?: string
  }
): Promise<{ id: string; owned: boolean } | null> {
  const { tenantId, projectId, unit } = input
  const identity = unit.unitKey.slice(unit.kind.length + 1)
  const container = unitContainerPath(identity, input.profile)
  const owners = await ownerEntitiesForPaths(tx, tenantId, projectId, [
    ...unit.sources.map((s) => s.path),
    container,
  ])
  const counts = new Map<string, number>()
  for (const owner of owners.filter((o) => o.path !== container))
    counts.set(owner.entityId, (counts.get(owner.entityId) ?? 0) + 1)
  const owned = [...counts.entries()].sort((a, b) => b[1] - a[1])[0]?.[0]
  if (owned) return { id: owned, owned: true }
  const parentEntityId = owners.find((o) => o.path === container)?.entityId
  const mapping = DOCS_UNIT_ENTITY_SHAPE[unit.kind]
  const containerType = input.profile?.containers.find(
    (c) => c.path === container
  )?.type
  if (
    'attachesTo' in mapping ||
    (mapping.onlyIn &&
      (!containerType || !mapping.onlyIn.includes(containerType)))
  ) {
    if ('attachesTo' in mapping && mapping.attachesTo === 'sdk-resource') {
      if (input.resourceEntityId)
        return { id: input.resourceEntityId, owned: true }
      const dot = identity.lastIndexOf('.')
      if (dot < 0) return null
      const resource = await tx.docsPage.findFirst({
        where: {
          tenantId,
          projectId,
          unitKey: `sdk-resource:${identity.slice(0, dot)}`,
        },
        select: { entityId: true },
      })
      return resource?.entityId ? { id: resource.entityId, owned: true } : null
    }
    return parentEntityId ? { id: parentEntityId, owned: true } : null
  }
  const shape = mapping.creates
  const now = BigInt(input.now)
  const entity = await tx.softwareEntity.upsert({
    where: {
      tenantId_projectId_key: { tenantId, projectId, key: input.entityKey },
    },
    create: {
      id: generateId('softwareEntity'),
      tenantId,
      projectId,
      key: input.entityKey,
      name: unit.title,
      kind: shape.kind,
      profile: shape.profile,
      origin: 'agent',
      evidenceSource:
        unit.confidence === 'observed' ? 'repository' : 'agent-inference',
      ...(parentEntityId ? { parentEntityId } : {}),
      createdAt: now,
      updatedAt: now,
    },
    update: {},
  })
  return { id: entity.id, owned: false }
}
