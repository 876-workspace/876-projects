import { beforeEach, expect, it, vi } from 'vitest'
const tx = vi.hoisted(() => ({
  projectSource: {
    upsert: vi.fn(async () => ({ id: 'src_1' })),
  },
  docsProjectConfig: {
    upsert: vi.fn(),
    updateMany: vi.fn(),
    findFirst: vi.fn(),
  },
  docsPage: {
    findMany: vi.fn(),
    findFirst: vi.fn(),
    findFirstOrThrow: vi.fn(),
    create: vi.fn(),
    update: vi.fn(),
  },
}))
const resolveForProject = vi.hoisted(() => vi.fn(async () => []))
vi.mock('../../../db/index.js', () => ({
  prisma: { $transaction: async (fn: (tx: unknown) => unknown) => fn(tx) },
}))
vi.mock('../../preferences/index.js', () => ({
  resolveForProject,
}))
vi.mock('../docs.hierarchy.repository.js', () => ({
  lockDocsHierarchy: vi.fn(),
}))
vi.mock('../docs.unit-entity.js', () => ({
  unitContainerPath: () => 'apps/api',
  resolveUnitEntity: vi.fn(async () => ({ id: 'entity_1' })),
}))
vi.mock('../docs.unit-publication.repository.js', () => ({
  publishBatch: vi.fn(
    async (
      _org: string,
      _tenant: string,
      _project: string,
      _input: unknown,
      _fp: string,
      hooks: {
        prepare: (tx: unknown) => Promise<unknown>
        finalize: (tx: unknown) => Promise<unknown>
      }
    ) => {
      await hooks.prepare(tx)
      return hooks.finalize(tx)
    }
  ),
}))
import { checkState, writeBatch } from '../docs.units.repository.js'
const profile = {
  containers: [],
  classifiedAt: '2026-10-24T00:00:00Z',
  detectorVersion: 'first',
}
beforeEach(() => {
  vi.clearAllMocks()
  tx.docsPage.findMany.mockResolvedValue([])
})
it('stores the first profile only and leaves repo writes disabled by default', async () => {
  let stored: unknown = null
  tx.docsProjectConfig.upsert.mockImplementation(async ({ create }) => {
    stored ??= create.profile
  })
  tx.docsProjectConfig.updateMany.mockImplementation(async ({ data }) => {
    stored ??= data.profile
  })
  tx.docsProjectConfig.findFirst.mockImplementation(async () => ({
    profile: stored,
    repoWrites: false,
  }))
  await checkState('t', 'p', { paths: [], profile })
  const state = await checkState('t', 'p', {
    paths: [],
    profile: { ...profile, detectorVersion: 'second' },
  })
  expect(state.profile).toEqual(profile)
  expect(state.repoWrites).toBe(false)
  expect(
    tx.docsProjectConfig.upsert.mock.calls.every(
      ([input]) => Object.keys(input.update).length === 0
    )
  ).toBe(true)
  expect(
    tx.docsProjectConfig.updateMany.mock.calls[0]?.[0].where.profile
  ).toHaveProperty('equals')
})
it('does not create a configuration on a read without profile', async () => {
  tx.docsProjectConfig.findFirst.mockResolvedValue(null)
  expect(await checkState('t', 'p', { paths: [] })).toEqual({
    profile: null,
    repoWrites: false,
    pages: [],
  })
  expect(tx.docsProjectConfig.upsert).not.toHaveBeenCalled()
  expect(tx.docsPage.findMany.mock.calls[0]?.[0].select).toEqual({
    unitKey: true,
    unitKind: true,
    title: true,
    unitStatus: true,
    sourceAnchors: true,
    entityId: true,
    sections: {
      where: { key: 'fields' },
      select: { bodyMarkdown: true },
    },
    revisions: {
      where: { state: 'draft', awaitingApproval: true },
      orderBy: { createdAt: 'desc' },
      take: 1,
      select: {
        sections: {
          where: { key: 'fields' },
          select: { bodyMarkdown: true },
        },
      },
    },
  })
})

it('publishes units while returning missingFields and D34 warnings without rejecting', async () => {
  tx.docsProjectConfig.findFirst.mockResolvedValue(null)
  tx.docsPage.findFirst.mockResolvedValue(null)
  tx.docsPage.create.mockResolvedValue({ id: 'parent_1' })
  let pageSeq = 0
  tx.docsPage.findFirstOrThrow.mockImplementation(async () => ({
    id: `page_${++pageSeq}`,
  }))
  tx.docsPage.update.mockImplementation(async ({ where, data }) => ({
    id: where.id,
    ...data,
  }))

  const result = await writeBatch('org_1', 'tenant_1', 'proj_1', {
    batchId: 'batch_warnings',
    units: [
      {
        unitKey: 'endpoint:apps/api/users',
        kind: 'endpoint',
        title: 'Users endpoint',
        summary: 'Users endpoint',
        fields: {
          method: 'POST',
          path: '/users',
        },
        sections: [
          { heading: 'Parameters', markdown: 'See fields.' },
          { heading: 'Request', markdown: 'Request body as before.' },
        ],
        sources: [{ path: 'apps/api/src/users.routes.ts', hash: 'abc' }],
        confidence: 'observed',
      },
      {
        unitKey: 'quickstart:apps/api/getting-started',
        kind: 'quickstart',
        title: 'Getting started',
        summary: 'Quickstart for API',
        fields: {
          goal: 'Run the API locally',
          prerequisites: ['Node 22'],
          steps: [
            { title: 'Start', instruction: 'Start server', code: 'pnpm dev' },
          ],
          result: 'Server listens on port 4000.',
        },
        sections: [
          { heading: 'Steps', markdown: '1. Run `pnpm dev`.' },
          { heading: 'Result', markdown: 'Server listens on port 4000.' },
        ],
        sources: [{ path: 'apps/api/package.json', hash: 'def' }],
        confidence: 'observed',
      },
    ],
  })

  expect(result.published).toHaveLength(2)
  expect(result.published[0]).toMatchObject({
    unitKey: 'endpoint:apps/api/users',
    pageId: 'page_1',
    status: 'draft',
    missingFields: [
      'auth',
      'permissions',
      'dataScope',
      'params',
      'requestBody',
      'responses',
      'errors',
      'sideEffects',
    ],
    warnings: [
      { section: 'Parameters', kind: 'placeholder' },
      { section: 'Request', kind: 'change-note', phrase: 'as before' },
    ],
  })
  expect(result.published[1]).toMatchObject({
    unitKey: 'quickstart:apps/api/getting-started',
    pageId: 'page_2',
    status: 'draft',
    missingFields: [],
    warnings: [{ section: 'Quickstart', kind: 'thin-quickstart' }],
  })
})

