import { beforeEach, expect, it, vi } from 'vitest'
vi.mock('../../tenants/index.js', () => ({
  resolveTenant: vi.fn(async () => ({ id: 't' })),
}))
vi.mock('../../projects/index.js', () => ({
  resolveProject: vi.fn(async () => ({ id: 'p' })),
}))
vi.mock('../docs.units.repository.js', () => ({
  checkState: vi.fn(),
  writeBatch: vi.fn(),
  anchors: (value: unknown) => value ?? [],
}))
import * as repository from '../docs.units.repository.js'
import {
  checkUnits,
  missingUnit,
  suggestedKind,
  writeUnits,
} from '../docs.units.js'

beforeEach(() => vi.clearAllMocks())
it('returns anchor coverage without bodies, detects stale hashes and templates only missing kinds', async () => {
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
  expect(Object.keys(result.data!.templates)).toEqual(['endpoint', 'component'])
  expect(JSON.stringify(result.data)).not.toMatch(/bodyMarkdown|contentJson/)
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
