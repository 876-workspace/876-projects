import { beforeEach, expect, it, vi } from 'vitest'
const owners = vi.hoisted(() => vi.fn())
vi.mock('../docs.requirements.repository.js', () => ({
  ownerEntitiesForPaths: owners,
}))
import {
  entityShapeForUnit,
  resolveUnitEntity,
  unitContainerPath,
} from '../docs.unit-entity.js'

const upsert = vi.fn(async ({ create }) => ({ id: 'new', ...create }))
const tx = { softwareEntity: { upsert } } as never
const unit = {
  kind: 'endpoint' as const,
  unitKey: 'endpoint:apps/api/users',
  title: 'Users',
  confidence: 'observed' as const,
  sources: [{ path: 'apps/api/src/users.ts' }],
}
const input = (extra = {}) => ({
  tenantId: 't',
  projectId: 'p',
  now: 1,
  entityKey: 'unit-k',
  unit,
  profile: null,
  ...extra,
})
const owner = (path: string, entityId: string) => ({
  path,
  entityId,
  entityKey: entityId,
  entityKind: 'module',
  entityName: entityId,
})
beforeEach(() => {
  vi.clearAllMocks()
})

it('maps unit kinds to entity kinds and profiles', () => {
  expect(entityShapeForUnit('feature')).toEqual({
    kind: 'feature',
    profile: 'product-feature',
  })
  expect(entityShapeForUnit('business-rule')).toEqual({
    kind: 'business-rule',
    profile: 'business-rule',
  })
  expect(entityShapeForUnit('endpoint')?.kind).toBe('api-resource')
  expect(entityShapeForUnit('data-model')?.kind).toBe('data-model')
  expect(entityShapeForUnit('integration')?.kind).toBe('integration')
  expect(entityShapeForUnit('concept')).toBeNull()
})

it('derives the container from the profile before the directory', () => {
  const profile = {
    containers: [{ path: 'apps/api' }],
  } as never
  expect(unitContainerPath('apps/api/users', profile)).toBe('apps/api')
  expect(unitContainerPath('lib/x/users', null)).toBe('lib/x')
  expect(unitContainerPath('statistics.ts', null)).toBe('.')
})

it('links to the entity owning the sources and creates nothing', async () => {
  owners.mockResolvedValue([
    owner('apps/api/src/users.ts', 'ent_owner'),
    owner('apps/api', 'ent_container'),
  ])
  expect(await resolveUnitEntity(tx, input())).toEqual({
    id: 'ent_owner',
    owned: true,
  })
  expect(upsert).not.toHaveBeenCalled()
})

it('creates an entity parented to the container owner when no source is owned', async () => {
  owners.mockResolvedValue([owner('apps/api', 'ent_container')])
  const result = await resolveUnitEntity(tx, input())
  expect(result?.owned).toBe(false)
  const create = upsert.mock.calls[0]![0].create
  expect(create).toMatchObject({
    key: 'unit-k',
    kind: 'api-resource',
    profile: 'http-api',
    parentEntityId: 'ent_container',
  })
})

it.each([
  ['job', 'worker', 'worker-job'],
  ['business-rule', 'business-rule', 'business-rule'],
] as const)(
  'creates the %s entity with its declared shape',
  async (kind, entityKind, profile) => {
    owners.mockResolvedValue([])
    await resolveUnitEntity(
      tx,
      input({ unit: { ...unit, kind, unitKey: `${kind}:apps/api/name` } })
    )
    expect(upsert.mock.calls[0]![0].create).toMatchObject({
      kind: entityKind,
      profile,
    })
  }
)

it('rejects an unowned config instead of creating an entity', async () => {
  owners.mockResolvedValue([])
  expect(
    await resolveUnitEntity(
      tx,
      input({
        unit: { ...unit, kind: 'config', unitKey: 'config:apps/api/config' },
      })
    )
  ).toBeNull()
  expect(upsert).not.toHaveBeenCalled()
})

it('attaches an sdk method to its resource page', async () => {
  owners.mockResolvedValue([])
  const findFirst = vi.fn().mockResolvedValue({ entityId: 'resource-entity' })
  const resourceTx = {
    softwareEntity: { upsert },
    docsPage: { findFirst },
  } as never
  expect(
    await resolveUnitEntity(
      resourceTx,
      input({
        unit: {
          ...unit,
          kind: 'sdk-method',
          unitKey: 'sdk-method:sdk/users.list',
        },
      })
    )
  ).toEqual({ id: 'resource-entity', owned: true })
  expect(findFirst).toHaveBeenCalledWith({
    where: { tenantId: 't', projectId: 'p', unitKey: 'sdk-resource:sdk/users' },
    select: { entityId: true },
  })
  expect(upsert).not.toHaveBeenCalled()
})

it('creates a parentless entity when the container is unowned', async () => {
  owners.mockResolvedValue([])
  await resolveUnitEntity(tx, input())
  expect(upsert.mock.calls[0]![0].create).not.toHaveProperty('parentEntityId')
})
