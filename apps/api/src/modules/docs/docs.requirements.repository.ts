import type { Prisma } from '../../db/generated/prisma/client.js'
import { prisma } from '../../db/index.js'
import { generateId } from '../../platform/ids.js'

export interface PathOwner {
  entityId?: string
  path: string
  entityKey: string
  entityKind: string
  entityName: string
}
export type PathOwnerWithId = PathOwner & { entityId: string }
type Db = Pick<Prisma.TransactionClient, 'softwareBinding' | 'softwareEntity'>

function candidates(path: string) {
  const out = [path]
  const parts = path.split('/')
  for (let i = parts.length - 1; i >= 1; i--) {
    const dir = parts.slice(0, i).join('/')
    out.push(dir, dir + '/')
  }
  return out
}

/** Software-map owner per path: the entity bound by the longest path locator. */
export async function ownersForPaths(
  tenantId: string,
  projectId: string,
  paths: readonly string[]
): Promise<PathOwner[]> {
  const owners = await ownerEntitiesForPaths(prisma, tenantId, projectId, paths)
  return owners.map((owner) => ({
    entityId: owner.entityId,
    path: owner.path,
    entityKey: owner.entityKey,
    entityKind: owner.entityKind,
    entityName: owner.entityName,
  }))
}

/** Bound path locators per Software Entity id. */
export async function pathsForEntities(
  tenantId: string,
  projectId: string,
  entityIds: readonly string[],
  db: Pick<Prisma.TransactionClient, 'softwareBindingLink'> = prisma
): Promise<Map<string, string[]>> {
  const result = new Map<string, string[]>()
  for (const id of entityIds) result.set(id, [])
  if (!entityIds.length) return result
  const links = await db.softwareBindingLink.findMany({
    where: {
      tenantId,
      projectId,
      ownerType: 'software-entity',
      ownerId: { in: [...entityIds] },
      binding: { kind: 'path' },
    },
    select: {
      ownerId: true,
      binding: { select: { locator: true } },
    },
    orderBy: [{ position: 'asc' }, { createdAt: 'asc' }],
  })
  for (const link of links) {
    const locator = link.binding.locator.replace(/^\.\//, '').replace(/\/$/, '')
    if (!locator) continue
    const list = result.get(link.ownerId) ?? []
    if (!list.includes(locator)) list.push(locator)
    result.set(link.ownerId, list)
  }
  return result
}

export async function updateEntityDocDepth(
  tenantId: string,
  projectId: string,
  entityId: string,
  docDepth: 'stub' | 'outline' | 'documented',
  db: Pick<Prisma.TransactionClient, 'softwareEntity'> = prisma
): Promise<void> {
  await db.softwareEntity.updateMany({
    where: { tenantId, projectId, id: entityId },
    data: { docDepth, updatedAt: BigInt(Math.floor(Date.now() / 1000)) },
  })
}

/** Same lookup with entity ids, usable inside a transaction. */
export async function ownerEntitiesForPaths(
  db: Db,
  tenantId: string,
  projectId: string,
  paths: readonly string[]
): Promise<PathOwnerWithId[]> {
  if (!paths.length) return []
  const locators = [...new Set(paths.flatMap(candidates))]
  const bindings = await db.softwareBinding.findMany({
    where: { tenantId, kind: 'path', locator: { in: locators } },
    select: {
      locator: true,
      links: {
        where: { projectId, ownerType: 'software-entity' },
        select: { ownerId: true },
      },
    },
  })
  const entityIds = [
    ...new Set(bindings.flatMap((b) => b.links.map((l) => l.ownerId))),
  ]
  if (!entityIds.length) return []
  const entities = await db.softwareEntity.findMany({
    where: { tenantId, projectId, id: { in: entityIds }, archivedAt: null },
    select: { id: true, key: true, kind: true, name: true },
  })
  const byId = new Map(entities.map((e) => [e.id, e]))
  const owners: PathOwnerWithId[] = []
  for (const path of paths) {
    let best: { len: number; id: string } | null = null
    for (const binding of bindings) {
      const locator = binding.locator.replace(/^\.\//, '').replace(/\/$/, '')
      if (path !== locator && !path.startsWith(locator + '/')) continue
      for (const link of binding.links)
        if (byId.has(link.ownerId) && (!best || locator.length > best.len))
          best = { len: locator.length, id: link.ownerId }
    }
    const entity = best ? byId.get(best.id) : undefined
    if (entity)
      owners.push({
        entityId: entity.id,
        path,
        entityKey: entity.key,
        entityKind: entity.kind,
        entityName: entity.name,
      })
  }
  return owners
}

export async function resolutionsForRun(
  tenantId: string,
  runId: string
): Promise<Map<string, string>> {
  const rows = await prisma.docsRequirementResolution.findMany({
    where: { tenantId, runId },
    select: { requirementId: true, reason: true },
  })
  return new Map(rows.map((r) => [r.requirementId, r.reason]))
}

export async function saveResolutions(
  tenantId: string,
  projectId: string,
  runId: string,
  items: readonly {
    requirementId: string
    rule: string
    tier: string
    path: string
    reason: string
  }[]
) {
  const now = BigInt(Math.floor(Date.now() / 1000))
  for (const item of items)
    await prisma.docsRequirementResolution.upsert({
      where: {
        tenantId_runId_requirementId: {
          tenantId,
          runId,
          requirementId: item.requirementId,
        },
      },
      create: {
        id: generateId('docsRequirementResolution'),
        tenantId,
        projectId,
        runId,
        ...item,
        createdAt: now,
      },
      update: { reason: item.reason, path: item.path },
    })
}

/** True when the Run's Issue is a feature. Null when the Run is unknown. */
export async function runIsFeature(
  tenantId: string,
  runId: string
): Promise<boolean | null> {
  const run = await prisma.run.findFirst({
    where: { tenantId, id: runId },
    select: { issue: { select: { typeKey: true } } },
  })
  return run ? run.issue.typeKey === 'feature' : null
}
