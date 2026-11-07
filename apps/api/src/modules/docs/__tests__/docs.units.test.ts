import { beforeEach, expect, it, vi } from 'vitest'
vi.mock('../../tenants/index.js', () => ({
  resolveTenant: vi.fn(async () => ({ id: 't' })),
}))
vi.mock('../../projects/index.js', () => ({
  resolveProject: vi.fn(async () => ({ id: 'p' })),
}))
vi.mock('../docs.requirements.repository.js', () => ({
  ownersForPaths: vi.fn(async () => []),
  resolutionsForRun: vi.fn(async () => new Map()),
  saveResolutions: vi.fn(async () => undefined),
  runIsFeature: vi.fn(async () => false),
}))
import * as requirementsRepository from '../docs.requirements.repository.js'
vi.mock('../docs.units.repository.js', () => ({
  checkState: vi.fn(),
  writeBatch: vi.fn(),
  anchors: (value: unknown) => value ?? [],
}))
import { DOCS_MESSAGES } from '@876/projects/contracts'
import * as repository from '../docs.units.repository.js'
import {
  checkUnits,
  missingUnit,
  suggestedKind,
  writeUnits,
} from '../docs.units.js'

beforeEach(() => vi.clearAllMocks())
it('returns anchor coverage without bodies, detects stale hashes and templates only open kinds (a stale anchor reopens the module requirement)', async () => {
  vi.mocked(repository.checkState).mockResolvedValue({
    profile: null,
    repoWrites: false,
    pages: [
      {
        unitKey: 'module:./thing',
        unitKind: 'module',
        title: 'Thing',
        unitStatus: 'draft',
        sourceAnchors: [{ path: 'src/thing.ts', hash: 'old' }],
      },
    ],
  })
  const result = await checkUnits('o', 'p', {
    paths: [
      { path: 'src/thing.ts', hash: 'new' },
      { path: 'src/routes/users.ts' },
      { path: 'src/components/Button.tsx' },
    ],
  })
  expect(result.data).toMatchObject({
    repoWrites: false,
    covered: [{ path: 'src/thing.ts', units: [{ stale: true }] }],
  })
  expect(Object.keys(result.data!.templates)).toEqual([
    'module',
    'endpoint',
    'component',
  ])
  expect(JSON.stringify(result.data)).not.toMatch(/bodyMarkdown|contentJson/)
})
const profile = {
  classifiedAt: '2026-10-24T00:00:00Z',
  detectorVersion: '2',
  containers: [
    {
      path: 'apps/billing-api',
      name: 'billing-api',
      type: 'service-api' as const,
      prototype: false,
      signals: [],
    },
  ],
}
const emptyState = { profile, repoWrites: false, pages: [] }
it('returns capability-shaped requirements, owners and verbatim rule text', async () => {
  vi.mocked(repository.checkState).mockResolvedValue(emptyState)
  vi.mocked(requirementsRepository.ownersForPaths).mockResolvedValue([
    {
      path: 'apps/billing-api/src/invoices.routes.ts',
      entityKey: 'invoicing',
      entityKind: 'capability',
      entityName: 'Invoicing',
    },
  ])
  const result = await checkUnits('o', 'p', {
    paths: [
      { path: 'apps/billing-api/src/invoices.routes.ts' },
      { path: 'apps/billing-api/src/services/late-fees.ts' },
    ],
  })
  expect(result.data!.owners).toHaveLength(1)
  expect(result.data!.requirements.slice(0, 2)).toMatchObject([
    {
      rule: 'http-route',
      tier: 'contract',
      status: 'open',
      suggestedUnitKey: 'endpoint:apps/billing-api/invoicing',
      entityKey: 'invoicing',
    },
    { rule: 'business-rule', tier: 'behaviour', status: 'open' },
  ])
  expect(Object.keys(result.data!.templates)).toEqual(
    expect.arrayContaining(['endpoint', 'business-rule'])
  )
})
it('marks a requirement satisfied by a page with its unit key', async () => {
  vi.mocked(repository.checkState).mockResolvedValue({
    ...emptyState,
    pages: [
      {
        unitKey: 'business-rule:apps/billing-api/late-fees',
        unitKind: 'business-rule',
        title: 'Late fees',
        unitStatus: 'draft',
        sourceAnchors: [],
      },
    ],
  })
  const result = await checkUnits('o', 'p', {
    paths: [{ path: 'apps/billing-api/src/services/late-fees.ts' }],
  })
  expect(result.data!.requirements[0].status).toBe('satisfied')
})
it('rejects generic and contract no-impact verbatim and persists specific ones only with a run', async () => {
  vi.mocked(repository.checkState).mockResolvedValue(emptyState)
  const paths = [
    { path: 'apps/billing-api/src/invoices.routes.ts' },
    { path: 'apps/billing-api/src/services/late-fees.ts' },
  ]
  const generic = await checkUnits('o', 'p', {
    runId: 'run',
    paths,
    noImpact: [
      { path: paths[0].path, reason: 'a specific enough reason for route' },
      { path: paths[1].path, reason: 'refactor' },
    ],
  })
  expect(generic.data!.rejected).toEqual([
    { path: paths[0].path, message: DOCS_MESSAGES.noImpactRejectedContract },
    { path: paths[1].path, message: DOCS_MESSAGES.noImpactRejectedReason },
  ])
  expect(requirementsRepository.saveResolutions).not.toHaveBeenCalled()
  const reason = 'Renamed a private helper; the rule page is unaffected.'
  const ok = await checkUnits('o', 'p', {
    runId: 'run',
    paths: [paths[1]],
    noImpact: [{ path: paths[1].path, reason }],
  })
  expect(ok.data!.requirements[0]).toMatchObject({
    status: 'no-impact',
    reason,
  })
  expect(requirementsRepository.saveResolutions).toHaveBeenCalledTimes(1)
  const unsaved = await checkUnits('o', 'p', {
    paths: [paths[1]],
    noImpact: [{ path: paths[1].path, reason }],
  })
  expect(unsaved.data!.requirements[0].status).toBe('no-impact')
  expect(requirementsRepository.saveResolutions).toHaveBeenCalledTimes(1)
})
it.each([
  ['src/routes/users.ts', 'endpoint'],
  ['components/Button.tsx', 'component'],
  ['apps/api/components/Button.tsx', 'component'],
  ['bin/main.ts', 'cli-command'],
  ['src/errors.ts', 'error'],
  ['.env.example', 'config'],
  ['prisma/schema/docs.prisma', 'data-model'],
  ['src/helpers.ts', 'module'],
])('suggests %s by path only', (path, kind) => {
  expect(suggestedKind(path)).toBe(kind)
})
it('chooses the most specific manifest container', () => {
  expect(
    missingUnit('apps/api/routes/users.ts', {
      classifiedAt: '2026-10-24T00:00:00Z',
      detectorVersion: '2',
      containers: [
        {
          path: '.',
          name: 'root',
          type: 'library-sdk',
          prototype: false,
          signals: [],
        },
        {
          path: 'apps/api',
          name: 'api',
          type: 'service-api',
          prototype: false,
          signals: [],
        },
      ],
    }).suggestedUnitKey
  ).toBe('endpoint:apps/api/routes/users')
})
it('publishes and forwards replay status', async () => {
  const input = { batchId: 'batch', units: [] }
  vi.mocked(repository.writeBatch)
    .mockResolvedValueOnce({ published: [], replayed: false })
    .mockResolvedValueOnce({ published: [], replayed: true })
  expect((await writeUnits('o', 'p', input)).data?.replayed).toBe(false)
  expect((await writeUnits('o', 'p', input)).data?.replayed).toBe(true)
})
