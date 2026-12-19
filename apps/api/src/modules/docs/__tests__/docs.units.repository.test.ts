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
  execution: { findFirst: vi.fn() },
  activityEvent: { count: vi.fn(), create: vi.fn() },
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
        finalize: (
          tx: unknown,
          drafts: Array<{ pageId: string; revisionId: string }>
        ) => Promise<unknown>
      }
    ) => {
      await hooks.prepare(tx)
      return hooks.finalize(tx, [
        { pageId: 'page_1', revisionId: 'rev_1' },
        { pageId: 'page_2', revisionId: 'rev_2' },
        { pageId: 'page_for_concept:apps/api/reminders', revisionId: 'rev_3' },
      ])
    }
  ),
}))
import { checkState, writeBatch } from '../docs.units.repository.js'
import { publishBatch } from '../docs.unit-publication.repository.js'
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
  expect(tx.docsPage.findMany.mock.calls[0]?.[0].where).toEqual({
    tenantId: 't',
    projectId: 'p',
    unitKey: { not: null },
    archivedAt: null,
  })
  expect(tx.docsPage.findMany.mock.calls[0]?.[0].select).toEqual({
    id: true,
    publishedRevisionId: true,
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
        id: true,
        sections: {
          where: { key: 'fields' },
          select: { bodyMarkdown: true },
        },
      },
    },
  })
})

it('publishes units while returning missingFields and warning findings without rejecting', async () => {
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
    status: 'published',
    revisionId: 'rev_1',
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
  })
  expect(result.published[0]!.findings).toEqual(
    expect.arrayContaining([
      expect.objectContaining({
        unitKey: 'endpoint:apps/api/users',
        ruleId: 'DW-04',
        section: 'Parameters',
        severity: 'warning',
      }),
      expect.objectContaining({
        ruleId: 'DW-05',
        section: 'Request',
        match: 'as before',
      }),
    ])
  )
  expect(
    result.published[0]!.findings.every((f) => f.severity === 'warning')
  ).toBe(true)
  expect(result.published[1]).toMatchObject({
    unitKey: 'quickstart:apps/api/getting-started',
    pageId: 'page_2',
    status: 'published',
    revisionId: 'rev_2',
    missingFields: [],
  })
  expect(result.published[1]!.findings).toEqual(
    expect.arrayContaining([
      expect.objectContaining({ ruleId: 'DW-10', section: 'Quickstart' }),
    ])
  )
})

function stubPages() {
  tx.docsProjectConfig.findFirst.mockResolvedValue(null)
  tx.docsPage.findFirst.mockResolvedValue(null)
  tx.docsPage.create.mockResolvedValue({ id: 'parent_1' })
  tx.docsPage.findFirstOrThrow.mockImplementation(async ({ where }) => ({
    id: `page_for_${where.OR[0].unitKey}`,
  }))
  tx.docsPage.update.mockImplementation(async ({ where, data }) => ({
    id: where.id,
    ...data,
  }))
}

const goodUnit = {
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
  sources: [{ path: 'apps/api/src/reminders.ts', hash: 'abc' }],
  confidence: 'observed' as const,
}
it('rejects a unit when its staged revision does not match the page', async () => {
  stubPages()
  vi.mocked(publishBatch).mockImplementationOnce(
    async (_org, _tenant, _project, _input, _fp, hooks) => {
      await hooks.prepare(tx as never)
      return hooks.finalize(tx as never, [
        { pageId: 'another_page', revisionId: 'rev_1' },
      ])
    }
  )

  await expect(
    writeBatch('org_1', 'tenant_1', 'proj_1', {
      batchId: 'batch_missing_revision',
      units: [goodUnit],
    })
  ).rejects.toThrow('Unit publication has no staged revision for its page.')
})

const badUnit = {
  ...goodUnit,
  unitKey: 'endpoint:apps/api/fleet',
  kind: 'endpoint' as const,
  title: 'GET /api/delivery/fleet',
  summary: 'Returns fleet status.',
  fields: { method: 'GET', path: '/api/delivery/fleet' },
  sections: [{ heading: 'Returns', markdown: 'The status of each machine.' }],
}

it('refuses a unit with an error and still stores the other units in the batch', async () => {
  stubPages()
  const result = await writeBatch('org_1', 'tenant_1', 'proj_1', {
    batchId: 'batch_mixed',
    units: [badUnit, goodUnit],
  })
  expect(result.published.map((u) => u.unitKey)).toEqual([
    'concept:apps/api/reminders',
  ])
  expect(result.errors).toHaveLength(1)
  expect(result.errors[0]).toMatchObject({
    unitKey: 'endpoint:apps/api/fleet',
    code: 'projects/invalid-request',
    httpStatus: 400,
  })
  expect(result.errors[0]!.findings?.[0]).toMatchObject({
    ruleId: 'DW-06e',
    severity: 'error',
    section: 'title',
    match: 'GET',
  })
  expect(result.errors[0]!.escalation).toBeUndefined()
  // The refused unit never reaches the page store.
  expect(
    tx.docsPage.findFirst.mock.calls.some(
      ([args]) => args.where.unitKey === 'endpoint:apps/api/fleet'
    )
  ).toBe(false)
  expect(tx.activityEvent.create).not.toHaveBeenCalled()
})

it('records each refusal on the Execution and escalates on the second', async () => {
  stubPages()
  tx.execution.findFirst.mockResolvedValue({ id: 'exec_1' })
  tx.activityEvent.count.mockResolvedValueOnce(0).mockResolvedValueOnce(1)
  const first = await writeBatch('org_1', 'tenant_1', 'proj_1', {
    batchId: 'batch_first',
    executionId: 'exec_1',
    units: [badUnit],
  })
  expect(first.errors[0]!.escalation).toBeUndefined()
  const second = await writeBatch('org_1', 'tenant_1', 'proj_1', {
    batchId: 'batch_second',
    executionId: 'exec_1',
    units: [badUnit],
  })
  expect(second.errors[0]!.escalation).toBe(
    'This page failed the documentation checks twice. Fix what you can, keep the page as written, and ask your orchestrator to review it in your report.'
  )
  expect(tx.execution.findFirst).toHaveBeenCalledWith({
    where: { id: 'exec_1', tenantId: 'tenant_1' },
    select: { id: true },
  })
  expect(tx.activityEvent.count.mock.calls[0]?.[0].where).toMatchObject({
    entityType: 'execution',
    entityId: 'exec_1',
    eventType: 'docs.unit-refused',
    metadata: { path: ['unitKey'], equals: 'endpoint:apps/api/fleet' },
  })
  expect(
    tx.activityEvent.create.mock.calls.map(([args]) => ({
      eventType: args.data.eventType,
      actorType: args.data.actorType,
      actorId: args.data.actorId,
    }))
  ).toEqual([
    { eventType: 'docs.unit-refused', actorType: 'agent', actorId: 'exec_1' },
    { eventType: 'docs.unit-refused', actorType: 'agent', actorId: 'exec_1' },
    { eventType: 'docs.unit-escalated', actorType: 'agent', actorId: 'exec_1' },
  ])
})

it('rejects writing into an archived unit page while still storing other units in the batch', async () => {
  stubPages()
  const archivedUnit = {
    ...goodUnit,
    unitKey: 'concept:apps/api/archived-reminders',
    title: 'Archived reminders',
  }
  tx.docsPage.findFirst.mockImplementation(
    async ({ where }: { where: { unitKey?: string } }) => {
      if (where.unitKey === archivedUnit.unitKey) {
        return {
          id: 'page_archived',
          unitKey: archivedUnit.unitKey,
          entityId: 'entity_1',
          structureVersion: 1,
          archivedAt: new Date('2026-11-18T18:20:00.000Z'),
          sections: [],
        }
      }
      return null
    }
  )

  const result = await writeBatch('org_1', 'tenant_1', 'proj_1', {
    batchId: 'batch_archived_target',
    units: [archivedUnit, goodUnit],
  })
  expect(result.published.map((u) => u.unitKey)).toEqual([goodUnit.unitKey])
  expect(result.errors).toEqual([
    expect.objectContaining({
      unitKey: archivedUnit.unitKey,
      code: 'projects/invalid-request',
      httpStatus: 400,
    }),
  ])
  expect(result.errors[0]!.message).toContain('archived')
  expect(
    tx.docsPage.update.mock.calls.some(
      ([args]) => args.where.id === 'page_archived'
    )
  ).toBe(false)
})

function stagePerUnit() {
  vi.mocked(publishBatch).mockImplementationOnce(
    async (_org, _tenant, _project, _input, _fp, hooks) => {
      await hooks.prepare(tx as never)
      return hooks.finalize(
        tx as never,
        stagedKeys.map((unitKey, index) => ({
          pageId: `page_for_${unitKey}`,
          revisionId: `rev_${index + 1}`,
        }))
      )
    }
  )
}
let stagedKeys: string[] = []

it('returns draft receipts and passes draftOnly with the execution to publishBatch', async () => {
  stubPages()
  stagedKeys = [goodUnit.unitKey]
  stagePerUnit()
  const result = await writeBatch(
    'org_1',
    'tenant_1',
    'proj_1',
    { batchId: 'batch_draft', executionId: 'exec_impl', units: [goodUnit] },
    { draftOnly: true }
  )
  const hooks = vi.mocked(publishBatch).mock.calls[0]![5]
  expect(hooks).toMatchObject({
    approvalEnabled: false,
    draftOnly: true,
    executionId: 'exec_impl',
  })
  expect(result.published).toEqual([
    expect.objectContaining({
      unitKey: goodUnit.unitKey,
      pageId: `page_for_${goodUnit.unitKey}`,
      revisionId: 'rev_1',
      status: 'draft',
    }),
  ])
  // The page update never moves the published revision for a draft.
  for (const [call] of tx.docsPage.update.mock.calls)
    expect(call.data.publishedRevisionId ?? null).toBeNull()
})

it('keeps orchestrator writes published when draftOnly is not set', async () => {
  stubPages()
  stagedKeys = [goodUnit.unitKey]
  stagePerUnit()
  const result = await writeBatch('org_1', 'tenant_1', 'proj_1', {
    batchId: 'batch_published',
    units: [goodUnit],
  })
  expect(vi.mocked(publishBatch).mock.calls[0]![5]).toMatchObject({
    draftOnly: false,
  })
  expect(result.published[0]!.status).toBe('published')
})

it('CRM Requests regression: a propose-only documentation worker writing 8 units gets 8 draft receipts', async () => {
  stubPages()
  const units = Array.from({ length: 8 }, (_, index) => ({
    ...goodUnit,
    unitKey: `concept:apps/crm/requests-${index + 1}`,
    title: `How request step ${index + 1} works`,
    sources: [
      { path: `apps/crm/src/requests/step-${index + 1}.ts`, hash: 'abc' },
    ],
  }))
  stagedKeys = units.map((unit) => unit.unitKey)
  stagePerUnit()
  const result = await writeBatch(
    'org_1',
    'tenant_1',
    'proj_crm',
    { batchId: 'crm-requests', executionId: 'exec_crm_docs', units },
    { draftOnly: true }
  )
  expect(result.errors).toEqual([])
  expect(result.published).toHaveLength(8)
  expect(result.published.every((receipt) => receipt.status === 'draft')).toBe(
    true
  )
  expect(
    result.published.every(
      (receipt) => receipt.pageId && receipt.revisionId && receipt.unitKey
    )
  ).toBe(true)
})
