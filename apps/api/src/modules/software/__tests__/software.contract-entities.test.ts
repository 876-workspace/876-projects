import { contractEntityKey } from '@876/projects/contracts'
import { describe, expect, it, vi } from 'vitest'

vi.mock('../../../db/index.js', () => ({ prisma: {} }))
vi.mock('../../docs/index.js', () => ({}))

import {
  contractBindingIdentity,
  upsertContractEntities,
  type ContractEntityInput,
} from '../software.contract-entities.js'

type Row = Record<string, unknown> & { id: string }

function fakeDb() {
  const entities: Row[] = []
  const bindings: Row[] = []
  const links: Row[] = []
  const relations: Row[] = []
  const matches = (row: Row, where: Record<string, unknown>) =>
    Object.entries(where).every(([field, condition]) => {
      const value = row[field] ?? null
      if (condition && typeof condition === 'object') {
        const c = condition as { in?: unknown[]; not?: unknown }
        if (c.in) return c.in.includes(value)
        if ('not' in c) return value !== c.not
      }
      return value === condition
    })
  const db = {
    softwareEntity: {
      findMany: vi.fn(async ({ where }: { where: Record<string, unknown> }) =>
        entities.filter((row) => matches(row, where)).map((row) => ({ ...row }))
      ),
      create: vi.fn(async ({ data }: { data: Row }) => {
        const row = { parentEntityId: null, archivedAt: null, ...data }
        entities.push(row)
        return { ...row }
      }),
      update: vi.fn(
        async ({
          where,
          data,
        }: {
          where: { id: string }
          data: Record<string, unknown>
        }) => {
          const row = entities.find((entry) => entry.id === where.id)!
          Object.assign(row, data)
          return { ...row }
        }
      ),
    },
    softwareBinding: {
      upsert: vi.fn(
        async ({
          where,
          create,
          update,
        }: {
          where: { tenantId_identityKey: { identityKey: string } }
          create: Row
          update: Record<string, unknown>
        }) => {
          const found = bindings.find(
            (row) => row.identityKey === where.tenantId_identityKey.identityKey
          )
          if (found) return Object.assign(found, update)
          bindings.push({ ...create })
          return create
        }
      ),
    },
    softwareBindingLink: {
      upsert: vi.fn(async ({ create }: { create: Row }) => {
        const found = links.find(
          (row) =>
            row.ownerId === create.ownerId &&
            row.bindingId === create.bindingId &&
            row.role === create.role
        )
        if (found) return found
        links.push({ ...create })
        return create
      }),
    },
    softwareEntityRelation: {
      upsert: vi.fn(async ({ create }: { create: Row }) => {
        const found = relations.find(
          (row) =>
            row.fromEntityId === create.fromEntityId &&
            row.toEntityId === create.toEntityId &&
            row.type === create.type
        )
        if (found) return found
        relations.push({ ...create })
        return create
      }),
    },
  }
  return { db, entities, bindings, links, relations }
}

const endpointKey = contractEntityKey(
  'api-endpoint',
  'apps/api',
  'GET /v1/issues'
)
const methodKey = contractEntityKey('sdk-method', 'sdk', 'issues.list')
const errorKey = contractEntityKey('error', 'sdk', 'projects/issue-not-found')
const typeKey = contractEntityKey('type', 'sdk', 'Issue')

function batch(
  overrides: Partial<Record<string, Partial<ContractEntityInput>>> = {}
): ContractEntityInput[] {
  const base: ContractEntityInput[] = [
    {
      key: endpointKey,
      kind: 'api-endpoint',
      name: 'GET /v1/issues',
      adapter: 'express-routes',
      symbol: { path: 'apps/api/src/issues.routes.ts', name: 'GET /v1/issues' },
      fingerprint: 'fp1:endpoint',
      relations: [
        { type: 'raises', toKey: errorKey },
        { type: 'uses-type', toKey: typeKey },
      ],
    },
    {
      key: methodKey,
      kind: 'sdk-method',
      name: 'issues.list',
      adapter: 'express-routes',
      symbol: { path: 'sdk/src/resources/issues.ts', name: 'list' },
      fingerprint: 'fp1:method',
      relations: [{ type: 'implements', toKey: endpointKey }],
    },
    {
      key: errorKey,
      kind: 'error',
      name: 'projects/issue-not-found',
      adapter: 'express-routes',
      symbol: { path: 'apps/api/src/http/errors.ts', name: 'issue-not-found' },
      fingerprint: 'fp1:error',
    },
    {
      key: typeKey,
      kind: 'type',
      name: 'Issue',
      adapter: 'express-routes',
      symbol: { path: 'sdk/src/types/issues.ts', name: 'Issue' },
      fingerprint: 'fp1:type',
    },
  ]
  return base.map((entity) => ({ ...entity, ...overrides[entity.key] }))
}

const run = (
  db: ReturnType<typeof fakeDb>['db'],
  entities: ContractEntityInput[],
  commit = 'c1',
  repositoryId = 'repo_1'
) =>
  upsertContractEntities('ten_1', 'prj_1', repositoryId, commit, entities, {
    db: db as never,
    now: 100,
  })

describe('contract entity keys', () => {
  it('equal the page unit key of the matching unit kind', () => {
    expect(endpointKey).toBe('endpoint:apps/api/GET /v1/issues')
    expect(methodKey).toBe('sdk-method:sdk/issues.list')
    expect(errorKey).toBe('error:sdk/projects/issue-not-found')
    expect(typeKey).toBe('type:sdk/Issue')
    expect(contractEntityKey('sdk', '.', 'client')).toBe('sdk:./client')
  })
})

describe('upsertContractEntities', () => {
  it('creates entities, symbol bindings and relations once; a repeat batch writes nothing', async () => {
    const fake = fakeDb()
    const first = await run(fake.db, batch())
    expect(first).toMatchObject({
      created: 4,
      updated: 0,
      relations: 3,
      removed: 0,
      rejected: [],
    })
    expect(fake.entities.map((row) => row.kind).sort()).toEqual([
      'api-endpoint',
      'error',
      'sdk-method',
      'type',
    ])
    expect(fake.bindings).toHaveLength(4)
    expect(fake.bindings.every((row) => row.kind === 'symbol')).toBe(true)
    expect(fake.links.every((row) => row.role === 'contract')).toBe(true)

    fake.db.softwareEntity.update.mockClear()
    fake.db.softwareEntity.create.mockClear()
    const second = await run(fake.db, batch())
    expect(second).toMatchObject({
      created: 0,
      updated: 0,
      unchanged: 4,
      removed: 0,
    })
    expect(fake.db.softwareEntity.create).not.toHaveBeenCalled()
    expect(fake.db.softwareEntity.update).not.toHaveBeenCalled()
    expect(fake.entities).toHaveLength(4)
    expect(fake.bindings).toHaveLength(4)
    expect(fake.links).toHaveLength(4)
    expect(fake.relations).toHaveLength(3)
  })

  it('keeps the entity and binding of a symbol that moved to another file', async () => {
    const fake = fakeDb()
    await run(fake.db, batch())
    const before = fake.entities.find((row) => row.key === methodKey)!
    const moved = await run(
      fake.db,
      batch({
        [methodKey]: {
          symbol: { path: 'sdk/src/resources/issues/list.ts', name: 'list' },
          fingerprint: 'fp1:method-2',
        },
      }),
      'c2'
    )
    expect(moved).toMatchObject({ created: 0, updated: 1 })
    const after = fake.entities.find((row) => row.key === methodKey)!
    expect(after.id).toBe(before.id)
    expect(fake.bindings).toHaveLength(4)
    const binding = fake.bindings.find(
      (row) =>
        row.identityKey ===
        contractBindingIdentity('prj_1', 'repo_1', methodKey, 'list')
    )!
    expect(binding.locator).toBe('sdk/src/resources/issues/list.ts')
    expect(binding.contractFingerprint).toBe('fp1:method-2')
    expect(
      (after.attributes as { contract: { commit: string } }).contract.commit
    ).toBe('c2')
  })

  it('marks a dropped symbol removed, never deletes it, and restores it when it returns', async () => {
    const fake = fakeDb()
    await run(fake.db, batch())
    const without = batch()
      .filter((entity) => entity.key !== typeKey)
      .map((entity) => ({
        ...entity,
        relations: entity.relations?.filter((r) => r.toKey !== typeKey),
      }))
    const dropped = await run(fake.db, without, 'c2')
    expect(dropped.removed).toBe(1)
    const removed = fake.entities.find((row) => row.key === typeKey)!
    expect(removed.lifecycle).toBe('removed')
    expect(fake.entities).toHaveLength(4)

    const back = await run(fake.db, batch(), 'c3')
    expect(back).toMatchObject({ restored: 1, removed: 0 })
    expect(fake.entities.find((row) => row.key === typeKey)!.lifecycle).toBe(
      'active'
    )
  })

  it('removes only contracts of the same repository and adapter', async () => {
    const fake = fakeDb()
    await run(fake.db, batch())
    const other: ContractEntityInput = {
      key: contractEntityKey('sdk-method', 'sdk', 'billing.charge'),
      kind: 'sdk-method',
      name: 'billing.charge',
      adapter: 'typescript-sdk',
      symbol: { path: 'sdk/src/billing.ts', name: 'charge' },
      fingerprint: 'fp1:charge',
    }
    const result = await run(fake.db, [other], 'c2')
    expect(result.removed).toBe(0)
    const otherRepo = await run(
      fake.db,
      [
        {
          ...other,
          key: contractEntityKey('api-endpoint', 'apps/web', 'GET /health'),
          kind: 'api-endpoint',
          adapter: 'express-routes',
        },
      ],
      'c2',
      'repo_2'
    )
    expect(otherRepo.removed).toBe(0)
    expect(
      fake.entities.filter((row) => row.lifecycle === 'removed')
    ).toHaveLength(0)
  })

  it('limits removal to the containers a partial run covered', async () => {
    const fake = fakeDb()
    const inContainer = (container: string) =>
      batch().map((entity) => ({ ...entity, container }))
    const sdk = inContainer('sdk').filter((e) => e.kind !== 'api-endpoint')
    const api = inContainer('apps/api').filter((e) => e.kind === 'api-endpoint')
    await run(fake.db, [...sdk, ...api])
    const partial = await upsertContractEntities(
      'ten_1',
      'prj_1',
      'repo_1',
      'c2',
      sdk.filter((entity) => entity.key !== typeKey),
      { db: fake.db as never, now: 100, scopeContainers: ['sdk'] }
    )
    expect(partial.removed).toBe(1)
    expect(
      fake.entities.find((row) => row.key === endpointKey)!.lifecycle
    ).toBe('active')
    expect(fake.entities.find((row) => row.key === typeKey)!.lifecycle).toBe(
      'removed'
    )
  })

  it('stores an API Resource that groups endpoints and keeps reader details', async () => {
    const fake = fakeDb()
    const resourceKey = 'api-resource:apps/api/issues'
    const result = await run(fake.db, [
      {
        key: resourceKey,
        kind: 'api-resource',
        name: 'issues',
        adapter: 'express-routes',
        container: 'apps/api',
        symbol: { path: 'apps/api/src/issues.routes.ts', name: 'issues' },
        fingerprint: 'fp1:resource',
      },
      {
        ...batch()[0]!,
        relations: [],
        parentKey: resourceKey,
        container: 'apps/api',
        details: { method: 'GET', path: '/v1/issues', middleware: ['auth'] },
      },
    ])
    expect(result).toMatchObject({ created: 2, rejected: [] })
    const resource = fake.entities.find((row) => row.key === resourceKey)!
    expect(resource).toMatchObject({
      kind: 'api-resource',
      profile: 'http-api',
    })
    const endpoint = fake.entities.find((row) => row.key === endpointKey)!
    expect(endpoint.parentEntityId).toBe(resource.id)
    expect(endpoint.attributes).toMatchObject({
      contract: { container: 'apps/api' },
      details: { middleware: ['auth'] },
    })
  })

  it('refuses relations whose kinds do not fit and keeps the rest of the batch', async () => {
    const fake = fakeDb()
    const result = await run(
      fake.db,
      batch({
        [errorKey]: { relations: [{ type: 'implements', toKey: endpointKey }] },
        [typeKey]: { relations: [{ type: 'raises', toKey: errorKey }] },
      })
    )
    expect(result.created).toBe(4)
    expect(result.relations).toBe(3)
    expect(result.rejected).toEqual([
      {
        key: errorKey,
        reason: 'implements cannot join error to api-endpoint.',
      },
      { key: typeKey, reason: 'raises cannot join type to error.' },
    ])
  })

  it('refuses a key that another kind already uses and a key the batch repeats', async () => {
    const fake = fakeDb()
    fake.entities.push({
      id: 'swent_old',
      tenantId: 'ten_1',
      projectId: 'prj_1',
      key: endpointKey,
      kind: 'api-resource',
      name: 'Issues',
      lifecycle: 'active',
      parentEntityId: null,
      archivedAt: null,
      attributes: null,
    })
    const [endpoint, method] = batch()
    const result = await run(fake.db, [
      { ...endpoint!, relations: [] },
      { ...method!, relations: [] },
      { ...method!, relations: [] },
    ])
    expect(result.created).toBe(1)
    expect(result.rejected).toEqual([
      {
        key: methodKey,
        reason: 'The batch holds this key twice; the first one is kept.',
      },
      {
        key: endpointKey,
        reason: 'An entity of kind api-resource already uses this key.',
      },
    ])
    expect(fake.entities.find((row) => row.id === 'swent_old')!.kind).toBe(
      'api-resource'
    )
  })
})
