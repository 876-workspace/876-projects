import { beforeEach, describe, expect, it, vi } from 'vitest'
import { projectSourceObservationSchema } from '@876/projects/contracts'

type StoredSourceRow = {
  id: string
  tenantId: string
  projectId: string
  key: string
  kind: string
  observation: unknown
  providerConnectionId: string | null
  lastObservedAt: bigint
}

const state = vi.hoisted(() => ({
  sources: [] as StoredSourceRow[],
}))

const mocks = vi.hoisted(() => ({
  tenants: { resolveTenant: vi.fn() },
  projects: { resolveProject: vi.fn() },
  configRepo: {
    getProjectConfig: vi.fn(),
    saveProjectConfig: vi.fn(),
  },
  softwareRepo: {
    listAll: vi.fn(),
  },
  tx: {
    projectSource: {
      upsert: vi.fn(
        async ({
          where,
          create,
          update,
        }: {
          where: {
            tenantId_projectId_key: {
              tenantId: string
              projectId: string
              key: string
            }
          }
          create: Omit<StoredSourceRow, 'providerConnectionId'>
          update: { observation: unknown; lastObservedAt: bigint }
        }) => {
          const { tenantId, projectId, key } = where.tenantId_projectId_key
          const existing = state.sources.find(
            (row) =>
              row.tenantId === tenantId &&
              row.projectId === projectId &&
              row.key === key
          )
          if (existing) {
            existing.observation = update.observation
            existing.lastObservedAt = update.lastObservedAt
            return existing
          }
          const created: StoredSourceRow = {
            ...create,
            providerConnectionId: null,
          }
          state.sources.push(created)
          return created
        }
      ),
    },
    docsProjectConfig: {
      findFirst: vi.fn(async () => null),
    },
    docsPage: {
      findFirst: vi.fn(async () => null),
      create: vi.fn(async () => ({ id: 'dpg_parent' })),
      findFirstOrThrow: vi.fn(async () => ({ id: 'dpg_1' })),
      update: vi.fn(
        async ({
          where,
          data,
        }: {
          where: { id: string }
          data: Record<string, unknown>
        }) => ({ id: where.id, ...data })
      ),
    },
  },
}))

vi.mock('../../tenants/index.js', () => mocks.tenants)
vi.mock('../../projects/index.js', () => mocks.projects)
vi.mock('../docs.project-config.repository.js', () => mocks.configRepo)
vi.mock('../../software/software.repository.js', () => mocks.softwareRepo)
vi.mock('../../preferences/index.js', () => ({
  resolveForProject: vi.fn(async () => []),
}))
vi.mock('../../../db/index.js', () => ({
  prisma: {
    $transaction: async (fn: (tx: unknown) => unknown) => fn(mocks.tx),
    projectSource: {
      findMany: vi.fn(
        async ({ where }: { where: { tenantId: string; projectId: string } }) =>
          state.sources.filter(
            (row) =>
              row.tenantId === where.tenantId &&
              row.projectId === where.projectId
          )
      ),
    },
  },
}))
vi.mock('../docs.hierarchy.repository.js', () => ({
  lockDocsHierarchy: vi.fn(),
}))
vi.mock('../docs.unit-entity.js', () => ({
  unitContainerPath: () => 'apps/api',
  resolveUnitEntity: vi.fn(async () => ({ id: 'sent_1' })),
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
        finalize: (
          tx: unknown,
          drafts: Array<{ pageId: string; revisionId: string }>
        ) => Promise<unknown>
      }
    ) => {
      await hooks.prepare(mocks.tx)
      return hooks.finalize(mocks.tx, [
        { pageId: 'dpg_1', revisionId: 'rev_1' },
      ])
    }
  ),
}))

// Real modules under test (unmocked): docs.units.repository, software.sources, docs.project-config.
const { docsUnitsSourceObservation, writeBatch } =
  await import('../docs.units.repository.js')
const { getProjectConfig } = await import('../docs.project-config.js')
const { listProjectSources, projectCapabilities } =
  await import('../../software/software.sources.js')

const TENANT = { id: 'prjten_fresh', organizationId: 'org_fresh' }
const PROJECT = { id: 'prj_fresh', tenantId: 'prjten_fresh', key: 'FRESH' }

const validUnit = {
  unitKey: 'concept:apps/api/reminders',
  kind: 'concept' as const,
  title: 'How invoice reminders work',
  summary: 'Explains when a customer receives an invoice reminder.',
  fields: {},
  sections: [
    {
      heading: 'Definition',
      markdown:
        'A reminder is an email that tells a customer an invoice is overdue.',
    },
  ],
  sources: [{ path: 'apps/api/src/reminders.ts', hash: 'abc123' }],
  confidence: 'observed' as const,
}

beforeEach(() => {
  vi.clearAllMocks()
  state.sources = []
  mocks.tenants.resolveTenant.mockResolvedValue(TENANT)
  mocks.projects.resolveProject.mockResolvedValue(PROJECT)
  mocks.configRepo.getProjectConfig.mockResolvedValue(null)
  mocks.softwareRepo.listAll.mockResolvedValue([])
})

describe('D2: docs.write -> projectSource observation -> getProjectConfig', () => {
  it('builds a docs-units observation that satisfies projectSourceObservationSchema without mocks', () => {
    const observation = docsUnitsSourceObservation({
      key: 'docs-units',
      rootPath: null,
      vcs: null,
      worktree: null,
      trust: 'client-observed',
      observedAt: 1700000000,
    })
    expect(projectSourceObservationSchema.parse(observation)).toEqual({
      key: 'docs-units',
      kind: 'workspace',
      rootPath: null,
      worktree: null,
      vcs: null,
      packageIdentity: null,
      manifests: [],
      trust: 'client-observed',
      observedAt: 1700000000,
    })
  })

  it('allows getProjectConfig and listProjectSources to succeed after writeBatch on a fresh project', async () => {
    const batch = await writeBatch(
      TENANT.organizationId,
      TENANT.id,
      PROJECT.id,
      {
        batchId: 'fresh-write-1',
        units: [validUnit],
      }
    )
    expect(batch.published).toHaveLength(1)
    expect(state.sources).toHaveLength(1)

    // Persisted observation parses cleanly against the strict contract schema.
    const parsedObservation = projectSourceObservationSchema.parse(
      state.sources[0]!.observation
    )
    expect(parsedObservation).toMatchObject({
      key: 'docs-units',
      kind: 'workspace',
      packageIdentity: null,
      manifests: [],
      trust: 'client-observed',
    })

    // Fresh project (no DocsProjectConfig row) runs real software.projectCapabilities without throwing.
    const config = await getProjectConfig(TENANT.organizationId, PROJECT.id)
    expect(config.error).toBeNull()
    expect(config.data).toEqual({
      object: 'projects.docs-project-config',
      archetypes: [],
      categoryGroups: [],
      updatedAt: 0,
    })

    const listed = await listProjectSources(TENANT.organizationId, PROJECT.id)
    expect(listed.error).toBeNull()
    expect(listed.data).toHaveLength(1)
    expect(listed.data?.[0]?.source.key).toBe('docs-units')
  })

  it('skips legacy unreadable project_sources rows instead of throwing in projectCapabilities and listProjectSources', async () => {
    state.sources.push(
      {
        id: 'psrc_legacy',
        tenantId: TENANT.id,
        projectId: PROJECT.id,
        key: 'docs-units',
        kind: 'workspace',
        // Pre-D2 shape missing kind, packageIdentity, manifests
        observation: {
          key: 'docs-units',
          rootPath: null,
          vcs: null,
          worktree: null,
          trust: 'client-observed',
          observedAt: 1700000000,
        },
        providerConnectionId: null,
        lastObservedAt: 1700000000n,
      },
      {
        id: 'psrc_valid',
        tenantId: TENANT.id,
        projectId: PROJECT.id,
        key: 'api-repo',
        kind: 'workspace',
        observation: {
          key: 'api-repo',
          kind: 'workspace',
          rootPath: null,
          worktree: null,
          vcs: null,
          packageIdentity: '@acme/api',
          manifests: [
            {
              path: 'package.json',
              language: 'typescript',
              dependencies: ['express'],
            },
          ],
          trust: 'client-observed',
          observedAt: 1700000100,
        },
        providerConnectionId: null,
        lastObservedAt: 1700000100n,
      }
    )

    const capabilities = await projectCapabilities(TENANT.id, PROJECT.id)
    expect(capabilities).toContain('http-api')

    const config = await getProjectConfig(TENANT.organizationId, PROJECT.id)
    expect(config.error).toBeNull()
    expect(config.data?.archetypes).toContain('api-first')

    const listed = await listProjectSources(TENANT.organizationId, PROJECT.id)
    expect(listed.error).toBeNull()
    expect(listed.data?.map((entry) => entry.source.key)).toEqual(['api-repo'])
  })
})
