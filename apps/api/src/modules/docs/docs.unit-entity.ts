import type {
  DocsProjectProfile,
  DocsUnitKind,
  SoftwareEntityKind,
  SoftwareProfile,
} from '@876/projects/contracts'
import type { Prisma } from '../../db/generated/prisma/client.js'
import { generateId } from '../../platform/ids.js'
import { ownerEntitiesForPaths } from './docs.requirements.repository.js'

/** Entity shape for a unit that has no owning entity on the Software map. */
export function entityShapeForUnit(kind: DocsUnitKind): {
  kind: SoftwareEntityKind
  profile: SoftwareProfile
} {
  switch (kind) {
    case 'feature':
      return { kind: 'feature', profile: 'product-feature' }
    case 'workflow':
      return { kind: 'workflow', profile: 'workflow' }
    case 'business-rule':
      return { kind: 'module', profile: 'business-rule' }
    case 'integration':
      return { kind: 'integration', profile: 'generic' }
    case 'sdk-resource':
    case 'sdk-method':
      return { kind: 'module', profile: 'sdk-library' }
    case 'endpoint':
      return { kind: 'api-resource', profile: 'http-api' }
    case 'data-model':
      return { kind: 'data-model', profile: 'data-model' }
    default:
      return { kind: 'module', profile: 'generic' }
  }
}

/** Longest-prefix profile container for a unit key identity, else its directory. */
export function unitContainerPath(
  identity: string,
  profile: DocsProjectProfile | null
): string {
  return (
    profile?.containers
      .filter((c) => identity.startsWith(c.path + '/'))
      .sort((a, b) => b.path.length - a.path.length)[0]?.path ??
    identity.slice(0, identity.lastIndexOf('/'))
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
  }
): Promise<{ id: string; owned: boolean }> {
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
  const shape = entityShapeForUnit(unit.kind)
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
