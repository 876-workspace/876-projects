import { beforeEach, describe, expect, it, vi } from 'vitest'

type Row = Record<string, unknown>
const db = vi.hoisted(() => ({
  entities: [] as Row[],
  bindings: [] as Row[],
  links: [] as Row[],
  pages: [] as Row[],
  sections: [] as Row[],
}))
const mocks = vi.hoisted(() => ({
  tenants: { resolveTenant: vi.fn() },
  projects: { resolveProject: vi.fn() },
  delivery: { listProjectRepositories: vi.fn() },
  software: { softwareModuleEnabled: vi.fn() },
}))
let n = 0
const tx = {
  $queryRaw: vi.fn(),
  softwareBindingLink: {
    findFirst: async ({
      where,
    }: {
      where: { binding: { identityKey: string } }
    }) =>
      db.links.find((l) => {
        const b = db.bindings.find((x) => x.id === l.bindingId)
        return b?.identityKey === where.binding.identityKey
      }) ?? null,
    upsert: async ({ create }: { create: Row }) => {
      if (
        !db.links.some(
          (l) =>
            l.ownerId === create.ownerId && l.bindingId === create.bindingId
        )
      )
        db.links.push(create)
    },
  },
  softwareBinding: {
    upsert: async ({ create }: { create: Row }) => {
      let b = db.bindings.find((x) => x.identityKey === create.identityKey)
      if (!b) db.bindings.push((b = create))
      return b
    },
  },
  softwareEntity: {
    findFirst: async ({ where }: { where: Row }) =>
      db.entities.find((e) =>
        where.id ? e.id === where.id : e.key === where.key
      ) ?? null,
    create: async ({ data }: { data: Row }) => {
      db.entities.push(data)
      return data
    },
  },
  docsPage: {
    findFirst: async ({ where }: { where: { OR: Row[] } }) =>
      db.pages.find((p) => where.OR.some((c) => p.unitKey === c.unitKey)) ??
      null,
    create: async ({ data }: { data: Row }) => {
      db.pages.push(data)
      return data
    },
  },
  docsSection: {
    create: async ({ data }: { data: Row }) => {
      db.sections.push(data)
      return data
    },
  },
}
vi.mock('../../../db/index.js', () => ({
  prisma: { $transaction: async (fn: (t: unknown) => unknown) => fn(tx) },
}))
vi.mock('../../../platform/ids.js', () => ({
  generateId: (kind: string) => `${kind}_${++n}`,
}))
vi.mock('../../tenants/index.js', () => mocks.tenants)
vi.mock('../../projects/index.js', () => mocks.projects)
vi.mock('../../delivery/index.js', () => mocks.delivery)
vi.mock('../../software/index.js', () => mocks.software)

const { initDocs, routeGroup, entitySlug } = await import('../docs.init.js')

const container = (
  path: string,
  name: string,
  type: string
): {
  path: string
  name: string
  type: never
  prototype: boolean
  signals: string[]
} => ({ path, name, type, prototype: false, signals: [] }) as never
const profile = {
  containers: [
    container('.', 'workspace', 'web-app'),
    container('apps/web', '@876/web', 'web-app'),
    container('apps/api', '@876/api', 'service-api'),
    container('packages/sdk', '@876/sdk', 'library-sdk'),
    container('packages/ui', '@876/ui', 'ui-kit'),
    container('apps/cli', 'tool', 'cli'),
    container('infra', 'infra', 'infrastructure'),
  ],
  classifiedAt: '2026-11-07T00:00:00Z',
  detectorVersion: 'test',
}

beforeEach(() => {
  for (const key of Object.keys(db) as (keyof typeof db)[]) db[key].length = 0
  vi.clearAllMocks()
  mocks.tenants.resolveTenant.mockResolvedValue({ id: 'ten_1' })
  mocks.projects.resolveProject.mockResolvedValue({ id: 'prj_1' })
  mocks.software.softwareModuleEnabled.mockResolvedValue(true)
  mocks.delivery.listProjectRepositories.mockResolvedValue({
    data: [{ repositoryId: 'repo_1' }],
    error: null,
  })
})

describe('docs init', () => {
  it('maps container types, skips root and infrastructure, and binds paths', async () => {
    const { data } = await initDocs('org', 'prj', { profile })
    expect(data!.entities.map((e) => [e.entityKey, e.kind, e.profile])).toEqual(
      [
        ['web', 'application', 'product-feature'],
        ['api', 'service', 'http-api'],
        ['sdk', 'package', 'sdk-library'],
        ['ui', 'package', 'sdk-library'],
        ['tool', 'application', 'cli'],
      ]
    )
    expect(data!.skipped.map((s) => s.container)).toEqual(['.', 'infra'])
    expect(db.bindings.map((b) => b.locator)).toEqual([
      'apps/web',
      'apps/api',
      'packages/sdk',
      'packages/ui',
      'apps/cli',
    ])
    expect(db.entities[0]).toMatchObject({
      origin: 'seed',
      evidenceSource: 'repository',
      confidence: 'medium',
      verificationState: 'inferred',
    })
  })

  it('creates stub pages with the fixed section and groups routes', async () => {
    const { data } = await initDocs('org', 'prj', {
      profile,
      names: [
        {
          container: 'apps/api',
          manifest: 'apps/api/package.json',
          models: ['User', 'User', 'Org'],
          routes: ['/v1/users', '/v1/users/{id}', '/v1/orgs/{id}', '/health'],
        },
      ],
    })
    const keys = data!.stubs.map((s) => s.unitKey)
    expect(keys).toContain('overview:apps/api/overview')
    expect(keys).toContain('data-model:apps/api/User')
    expect(keys).toContain('data-model:apps/api/Org')
    expect(keys.filter((k) => k.startsWith('endpoint:'))).toEqual([
      'endpoint:apps/api/users',
      'endpoint:apps/api/orgs',
      'endpoint:apps/api/health',
    ])
    const page = db.pages.find(
      (p) => p.unitKey === 'overview:apps/api/overview'
    )
    expect(page).toMatchObject({
      unitStatus: 'stub',
      sourceAnchors: [{ path: 'apps/api/package.json' }],
    })
    expect(db.sections[0]).toMatchObject({
      title: 'Not yet documented',
      bodyMarkdown:
        'This page fills in as agents change this code. Its source is mapped; nothing has been written about it yet.',
    })
    expect(db.sections).toHaveLength(db.pages.length)
  })

  it('is idempotent and reuses entities bound to the same path', async () => {
    await initDocs('org', 'prj', { profile })
    const entities = db.entities.length
    const pages = db.pages.length
    const again = await initDocs('org', 'prj', { profile })
    expect(db.entities).toHaveLength(entities)
    expect(db.pages).toHaveLength(pages)
    expect(db.links).toHaveLength(5)
    expect(again.data!.entities.every((e) => !e.created)).toBe(true)
    expect(again.data!.stubs.every((s) => !s.created)).toBe(true)
    // Renamed package, same path: the binding identifies the entity.
    const renamed = {
      ...profile,
      containers: [container('apps/web', '@876/website', 'web-app')],
    }
    const result = await initDocs('org', 'prj', { profile: renamed })
    expect(result.data!.entities[0]).toMatchObject({
      entityKey: 'web',
      created: false,
    })
  })

  it('reports the same result without writing on a dry run', async () => {
    const dry = await initDocs('org', 'prj', { profile, dryRun: true })
    expect(db.entities).toHaveLength(0)
    expect(db.pages).toHaveLength(0)
    expect(db.bindings).toHaveLength(0)
    const real = await initDocs('org', 'prj', { profile })
    expect(dry.data).toEqual({ ...real.data, dryRun: true })
  })

  it('maps a lone root container and deduplicates keys', async () => {
    const solo = await initDocs('org', 'prj', {
      profile: { ...profile, containers: [container('.', 'lone', 'cli')] },
    })
    expect(solo.data!.entities[0]).toMatchObject({
      container: '.',
      entityKey: 'lone',
    })
    expect(db.bindings).toHaveLength(0)
    const twin = await initDocs('org', 'prj', {
      profile: {
        ...profile,
        containers: [
          container('a/x', 'same', 'library-sdk'),
          container('b/x', 'same', 'library-sdk'),
        ],
      },
    })
    expect(twin.data!.entities.map((e) => e.entityKey)).toEqual([
      'same',
      'same-b-x',
    ])
  })

  it('caps stubs and keeps every overview', async () => {
    const { data } = await initDocs('org', 'prj', {
      dryRun: true,
      profile,
      names: [
        {
          container: 'apps/api',
          models: Array.from({ length: 300 }, (_, i) => `A${i}`),
        },
        {
          container: 'apps/web',
          models: Array.from({ length: 300 }, (_, i) => `B${i}`),
        },
      ],
    })
    expect(data!.stubs).toHaveLength(500)
    expect(
      data!.stubs.filter((s) => s.unitKey.startsWith('overview:'))
    ).toHaveLength(5)
    expect(data!.skipped.some((s) => /cap/.test(s.reason))).toBe(true)
  })

  it('derives slugs and route groups', () => {
    expect(entitySlug('@876/Projects API', 'x')).toBe('projects-api')
    expect(routeGroup('/api/v2/Billing-Plans/{id}')).toBe('billing-plans')
    expect(routeGroup('/')).toBe('root')
  })

  it('rejects an unlinked repository and a missing project', async () => {
    const bad = await initDocs('org', 'prj', { profile, repositoryId: 'other' })
    expect(bad.error).toBeTruthy()
    mocks.projects.resolveProject.mockResolvedValue(null)
    expect((await initDocs('org', 'prj', { profile })).error).toBeTruthy()
  })
})
