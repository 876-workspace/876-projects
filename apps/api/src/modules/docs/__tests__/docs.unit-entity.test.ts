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
    kind: 'module',
    profile: 'business-rule',
  })
  expect(entityShapeForUnit('endpoint').kind).toBe('api-resource')
  expect(entityShapeForUnit('data-model').kind).toBe('data-model')
  expect(entityShapeForUnit('integration').kind).toBe('integration')
  expect(entityShapeForUnit('concept').kind).toBe('module')
})

it('derives the container from the profile before the directory', () => {
  const profile = {
    containers: [{ path: 'apps/api' }],
  } as never
  expect(unitContainerPath('apps/api/users', profile)).toBe('apps/api')
  expect(unitContainerPath('lib/x/users', null)).toBe('lib/x')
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
  expect(result.owned).toBe(false)
  const create = upsert.mock.calls[0]![0].create
  expect(create).toMatchObject({
    key: 'unit-k',
    kind: 'api-resource',
    profile: 'http-api',
    parentEntityId: 'ent_container',
  })
})

it('creates a parentless entity when the container is unowned', async () => {
  owners.mockResolvedValue([])
  await resolveUnitEntity(tx, input())
  expect(upsert.mock.calls[0]![0].create).not.toHaveProperty('parentEntityId')
})
