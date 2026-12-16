import { readFileSync } from 'node:fs'
import { DatabaseSync } from 'node:sqlite'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { PreferenceValue } from '@876/projects/preferences'

const mocks = vi.hoisted(() => ({
  tenants: { resolveTenant: vi.fn() },
  projects: { resolveProject: vi.fn() },
  software: {
    projectCapabilities: vi.fn(),
    listEntities: vi.fn(),
  },
  configRepo: {
    getProjectConfig: vi.fn(),
    saveProjectConfig: vi.fn(),
  },
  moduleStateRepo: {
    list: vi.fn(),
    update: vi.fn(),
  },
  preferencesRepo: {
    listValues: vi.fn<() => Promise<PreferenceValue[]>>(),
    leadTeamId: vi.fn<() => Promise<string | null>>(),
  },
  tx: {
    projectSource: {
      upsert: vi.fn(async () => ({ id: 'psrc_1' })),
    },
    docsProjectConfig: {
      findFirst: vi.fn(),
    },
    docsPage: {
      findFirst: vi.fn(),
      create: vi.fn(),
      findFirstOrThrow: vi.fn(),
      update: vi.fn(),
    },
  },
  publishBatch: vi.fn(),
}))

vi.mock('../../tenants/index.js', () => mocks.tenants)
vi.mock('../../projects/index.js', () => mocks.projects)
vi.mock('../../software/index.js', () => mocks.software)
vi.mock('../docs.project-config.repository.js', () => mocks.configRepo)
vi.mock(
  '../../module-state/module-state.repository.js',
  () => mocks.moduleStateRepo
)
vi.mock(
  '../../preferences/preferences.repository.js',
  () => mocks.preferencesRepo
)
vi.mock('../../delivery/index.js', () => ({
  resolveEnabledTenant: async () => ({
    data: { id: 'prjten_new' },
    error: null,
  }),
}))
vi.mock('../../guidance/index.js', () => ({
  bumpGuidanceVersion: vi.fn(),
}))
vi.mock('../../../db/index.js', () => ({
  prisma: {
    $transaction: async (fn: (tx: unknown) => unknown) => fn(mocks.tx),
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
  publishBatch: mocks.publishBatch,
}))

const projectConfig = await import('../docs.project-config.js')
const moduleState = await import('../../module-state/module-state.service.js')
const preferences = await import('../../preferences/index.js')
const unitsRepo = await import('../docs.units.repository.js')

const TENANT = { id: 'prjten_new', organizationId: 'org_new' }
const PROJECT = { id: 'prj_new', tenantId: 'prjten_new', key: 'NEW' }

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
  mocks.tenants.resolveTenant.mockResolvedValue(TENANT)
  mocks.projects.resolveProject.mockResolvedValue(PROJECT)
  mocks.software.projectCapabilities.mockResolvedValue([])
  mocks.software.listEntities.mockResolvedValue([])
  mocks.configRepo.getProjectConfig.mockResolvedValue(null)
  mocks.moduleStateRepo.list.mockResolvedValue([])
  mocks.preferencesRepo.listValues.mockResolvedValue([])
  mocks.preferencesRepo.leadTeamId.mockResolvedValue(null)
  mocks.tx.docsProjectConfig.findFirst.mockResolvedValue(null)
  mocks.tx.docsPage.findFirst.mockResolvedValue(null)
  mocks.tx.docsPage.create.mockResolvedValue({ id: 'dpg_parent' })
  mocks.tx.docsPage.findFirstOrThrow.mockResolvedValue({ id: 'dpg_1' })
  mocks.tx.docsPage.update.mockImplementation(
    async ({
      where,
      data,
    }: {
      where: { id: string }
      data: Record<string, unknown>
    }) => ({
      id: where.id,
      ...data,
    })
  )
  mocks.publishBatch.mockImplementation(
    async (
      _org: string,
      _tenant: string,
      _project: string,
      _input: unknown,
      _fp: string,
      hooks: {
        approvalEnabled: boolean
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
  )
})

describe('D07 docs defaults and project config', () => {
  it('enables the docs module and leaves approval off by default for a new project', async () => {
    const configResult = await projectConfig.getProjectConfig(
      TENANT.organizationId,
      PROJECT.id
    )
    expect(configResult.error).toBeNull()
    expect(configResult.data).toEqual({
      object: 'projects.docs-project-config',
      archetypes: [],
      categoryGroups: [],
      updatedAt: 0,
    })

    const states = await moduleState.listModuleStates(TENANT.organizationId, [
      'projects',
      'issues',
      'documentation',
      'client-portal',
      'delivery',
      'time-tracking',
      'project-finance',
    ])
    expect(states.error).toBeNull()
    expect(
      states.data?.find((row) => row.module === 'documentation')
    ).toMatchObject({
      module: 'documentation',
      isEnabled: true,
      entitled: true,
      effective: true,
      updatedBy: null,
      updatedAt: null,
    })
    // D07 keeps these modules optional; client portal and project finance are
    // also off until the organization switches them on.
    for (const [optionalKey, isEnabled] of [
      ['client-portal', false],
      ['delivery', true],
      ['time-tracking', true],
      ['project-finance', false],
    ] as const) {
      const row = states.data?.find((item) => item.module === optionalKey)
      expect(row).toMatchObject({
        module: optionalKey,
        optional: true,
        isEnabled,
      })
    }

    const effective = await moduleState.effectiveModules(
      TENANT.organizationId,
      ['projects', 'issues', 'documentation']
    )
    expect(effective).toEqual({
      data: ['projects', 'issues', 'documentation'],
      error: null,
    })

    const resolvedApproval = await preferences.resolveForProject(
      TENANT.organizationId,
      PROJECT.id,
      ['docs.approval']
    )
    expect(resolvedApproval).toEqual([
      {
        key: 'docs.approval',
        value: 'off',
        source: 'default',
        sourceScopeId: null,
        lockedBy: null,
        revision: null,
        enforced: true,
      },
    ])

    mocks.preferencesRepo.listValues.mockClear()

    const batch = await unitsRepo.writeBatch(
      TENANT.organizationId,
      TENANT.id,
      PROJECT.id,
      { batchId: 'new-project-default', units: [validUnit] }
    )
    expect(mocks.preferencesRepo.listValues).toHaveBeenCalled()
    expect(mocks.preferencesRepo.listValues).toHaveBeenCalledWith(
      TENANT.organizationId,
      expect.arrayContaining(['docs.approval']),
      { excludeUserIdsOtherThan: null }
    )
    expect(mocks.publishBatch).toHaveBeenCalledOnce()
    expect(mocks.publishBatch.mock.calls[0]?.[5]).toMatchObject({
      approvalEnabled: false,
    })
    expect(batch.approvalEnabled).toBe(false)
    expect(batch.published).toHaveLength(1)
    expect(batch.published[0]).toMatchObject({
      unitKey: validUnit.unitKey,
      status: 'published',
      revisionId: 'rev_1',
    })
  })

  it('honors an explicit project docs.approval override when turned on', async () => {
    mocks.preferencesRepo.listValues.mockResolvedValue([
      {
        id: 'pref_1',
        organizationId: TENANT.organizationId,
        key: 'docs.approval',
        scopeType: 'project',
        scopeId: PROJECT.id,
        value: 'on',
        locked: false,
        revision: 1,
        updatedBy: 'usr_1',
        createdAt: 1700000000,
        updatedAt: 1700000000,
      },
    ])

    const batch = await unitsRepo.writeBatch(
      TENANT.organizationId,
      TENANT.id,
      PROJECT.id,
      { batchId: 'explicit-approval-on', units: [validUnit] }
    )
    expect(mocks.publishBatch).toHaveBeenCalledOnce()
    expect(mocks.publishBatch.mock.calls[0]?.[5]).toMatchObject({
      approvalEnabled: true,
    })
    expect(batch.approvalEnabled).toBe(true)
    expect(batch.published[0]).toMatchObject({
      unitKey: validUnit.unitKey,
      status: 'awaiting-approval',
    })
  })

  it('infers archetypes when no DocsProjectConfig row exists and returns persisted config when present', async () => {
    mocks.software.listEntities.mockResolvedValue([{ profile: 'http-api' }])
    const inferred = await projectConfig.getProjectConfig(
      TENANT.organizationId,
      PROJECT.id
    )
    expect(inferred.error).toBeNull()
    expect(inferred.data?.archetypes).toEqual(['api-first'])
    expect(inferred.data?.categoryGroups).toContain('API reference')

    mocks.software.projectCapabilities.mockClear()
    mocks.software.listEntities.mockClear()
    mocks.configRepo.getProjectConfig.mockResolvedValue({
      id: 'dcfg_1',
      tenantId: TENANT.id,
      projectId: PROJECT.id,
      archetypes: ['sdk'],
      categoryGroups: [
        'Install',
        'Quickstart',
        'API reference',
        'Guides',
        'Migration',
      ],
      updatedAt: 1700000000n,
    })
    const persisted = await projectConfig.getProjectConfig(
      TENANT.organizationId,
      PROJECT.id
    )
    expect(persisted.error).toBeNull()
    expect(persisted.data).toMatchObject({
      object: 'projects.docs-project-config',
      archetypes: ['sdk'],
      updatedAt: 1700000000,
    })
    expect(mocks.software.projectCapabilities).not.toHaveBeenCalled()
    expect(mocks.software.listEntities).not.toHaveBeenCalled()
  })

  it('still infers archetypes when a newly created default DocsProjectConfig row has empty archetypes', async () => {
    mocks.configRepo.getProjectConfig.mockResolvedValue({
      id: 'dcfg_default',
      tenantId: TENANT.id,
      projectId: PROJECT.id,
      archetypes: [],
      categoryGroups: [],
      repoWrites: false,
      updatedAt: 1700000000n,
    })
    mocks.software.listEntities.mockResolvedValue([{ profile: 'http-api' }])
    const inferred = await projectConfig.getProjectConfig(
      TENANT.organizationId,
      PROJECT.id
    )
    expect(inferred.error).toBeNull()
    expect(inferred.data).toMatchObject({
      object: 'projects.docs-project-config',
      archetypes: ['api-first'],
      updatedAt: 1700000000,
    })
    expect(inferred.data?.categoryGroups).toContain('API reference')
  })

  it('persists valid archetype updates and rejects empty archetype lists', async () => {
    const invalid = await projectConfig.updateProjectConfig(
      TENANT.organizationId,
      PROJECT.id,
      { archetypes: [] }
    )
    expect(invalid.data).toBeNull()
    expect(invalid.error?.code).toBe('projects/invalid-request')
    expect(mocks.configRepo.saveProjectConfig).not.toHaveBeenCalled()

    mocks.configRepo.saveProjectConfig.mockImplementation(
      async (input: {
        archetypes: string[]
        categoryGroups: string[]
        updatedAt: bigint
      }) => input
    )
    const updated = await projectConfig.updateProjectConfig(
      TENANT.organizationId,
      PROJECT.id,
      { archetypes: ['api-first', 'sdk'] }
    )
    expect(updated.error).toBeNull()
    expect(updated.data?.archetypes).toEqual(['api-first', 'sdk'])
    expect(updated.data?.categoryGroups).toContain('API reference')
    expect(mocks.configRepo.saveProjectConfig).toHaveBeenCalledOnce()
  })

  it('backfill migration preserves explicit enabled rows and enables docs for unset local orgs idempotently', () => {
    const sql = readFileSync(
      new URL(
        '../../../../prisma/migrations/20261119010718_docs_default_on/migration.sql',
        import.meta.url
      ),
      'utf8'
    )

    const db = new DatabaseSync(':memory:')
    try {
      db.exec(`
        CREATE TABLE "projects_organization_modules" (
          "id" TEXT PRIMARY KEY,
          "tenant_id" TEXT NOT NULL,
          "module" TEXT NOT NULL,
          "is_enabled" BOOLEAN NOT NULL DEFAULT TRUE,
          "updated_by" TEXT,
          "created_at" INTEGER NOT NULL,
          "updated_at" INTEGER NOT NULL,
          UNIQUE ("tenant_id", "module")
        );
        CREATE TABLE "projects_local_organizations" (
          "id" TEXT PRIMARY KEY,
          "name" TEXT NOT NULL,
          "slug" TEXT NOT NULL UNIQUE,
          "active" BOOLEAN NOT NULL DEFAULT TRUE
        );
        CREATE TABLE "projects_local_modules" (
          "organizationId" TEXT NOT NULL,
          "key" TEXT NOT NULL,
          "enabled" BOOLEAN NOT NULL DEFAULT TRUE,
          PRIMARY KEY ("organizationId", "key")
        );
      `)

      db.exec(`
        INSERT INTO "projects_organization_modules"
          ("id", "tenant_id", "module", "is_enabled", "updated_by", "created_at", "updated_at")
        VALUES
          ('mod_doc_on', 'prjten_1', 'documentation', TRUE, 'usr_admin', 1700000000, 1700000100),
          ('mod_sw_on', 'prjten_2', 'software', TRUE, 'usr_legacy', 1700000000, 1700000200),
          ('mod_doc_off', 'prjten_3', 'documentation', FALSE, 'usr_admin', 1700000000, 1700000300);

        INSERT INTO "projects_local_organizations" ("id", "name", "slug", "active")
        VALUES
          ('org_unset', 'Unset Org', 'unset-org', TRUE),
          ('org_explicit_on', 'Explicit On Org', 'explicit-on-org', TRUE),
          ('org_explicit_off', 'Explicit Off Org', 'explicit-off-org', TRUE),
          ('org_legacy_off', 'Legacy Off Org', 'legacy-off-org', TRUE),
          ('org_legacy_on', 'Legacy On Org', 'legacy-on-org', TRUE);

        INSERT INTO "projects_local_modules" ("organizationId", "key", "enabled")
        VALUES
          ('org_explicit_on', 'documentation', TRUE),
          ('org_explicit_off', 'documentation', FALSE),
          ('org_legacy_off', 'software', FALSE),
          ('org_legacy_on', 'software', TRUE);
      `)

      db.exec(sql)
      db.exec(sql)

      const orgModules = db
        .prepare(
          'SELECT "id", "tenant_id", "module", "is_enabled", "updated_by", "created_at", "updated_at" FROM "projects_organization_modules" ORDER BY "id"'
        )
        .all()
        .map((row) => ({ ...row }))
      expect(orgModules).toEqual([
        {
          id: 'mod_doc_off',
          tenant_id: 'prjten_3',
          module: 'documentation',
          is_enabled: 0,
          updated_by: 'usr_admin',
          created_at: 1700000000,
          updated_at: 1700000300,
        },
        {
          id: 'mod_doc_on',
          tenant_id: 'prjten_1',
          module: 'documentation',
          is_enabled: 1,
          updated_by: 'usr_admin',
          created_at: 1700000000,
          updated_at: 1700000100,
        },
        {
          id: 'mod_sw_on',
          tenant_id: 'prjten_2',
          module: 'software',
          is_enabled: 1,
          updated_by: 'usr_legacy',
          created_at: 1700000000,
          updated_at: 1700000200,
        },
      ])

      const localModules = db
        .prepare(
          'SELECT "organizationId", "key", "enabled" FROM "projects_local_modules" ORDER BY "organizationId", "key"'
        )
        .all()
        .map((row) => ({ ...row }))
      expect(localModules).toEqual([
        {
          organizationId: 'org_explicit_off',
          key: 'documentation',
          enabled: 0,
        },
        {
          organizationId: 'org_explicit_on',
          key: 'documentation',
          enabled: 1,
        },
        { organizationId: 'org_legacy_off', key: 'software', enabled: 0 },
        { organizationId: 'org_legacy_on', key: 'documentation', enabled: 1 },
        { organizationId: 'org_legacy_on', key: 'software', enabled: 1 },
        { organizationId: 'org_unset', key: 'documentation', enabled: 1 },
      ])
    } finally {
      db.close()
    }

    const executableSql = sql
      .replace(/\/\*[\s\S]*?\*\//g, '')
      .replace(/--.*$/gm, '')
      .trim()
    expect(executableSql).not.toMatch(/\b(DELETE|UPDATE|TRUNCATE)\b/i)
  })
})
