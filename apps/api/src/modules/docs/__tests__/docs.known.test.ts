import { beforeEach, describe, expect, it, vi } from 'vitest'
import { DOCS_MESSAGES } from '@876/projects/contracts'

const mocks = vi.hoisted(() => ({
  ownerEntitiesForPaths: vi.fn(),
  docsPageFindMany: vi.fn(),
  decisionReferenceFindMany: vi.fn(),
  docsProjectConfigFindFirst: vi.fn(),
  ownersForPaths: vi.fn(),
  runIsFeature: vi.fn(),
  resolveForProject: vi.fn(),
  resolveOrganizationId: vi.fn(),
  resolveTenant: vi.fn(),
  requireDeliveryEnabled: vi.fn(),
  resolveRun: vi.fn(),
  retrieveIssue: vi.fn(),
  listComments: vi.fn(),
  latestFinalReportForBrief: vi.fn(),
  retrieveBrief: vi.fn(),
  retrieveExecution: vi.fn(),
  listStepsByRun: vi.fn(),
  listBriefsByRun: vi.fn(),
  listDecisionsByRun: vi.fn(),
  listDependenciesByRun: vi.fn(),
  listCriteriaByIssue: vi.fn(),
  listChecksByRun: vi.fn(),
  listBriefAttemptSummaries: vi.fn(),
  listReferencesToTarget: vi.fn(),
  listDecisionsByScope: vi.fn(),
  retrieveDecision: vi.fn(),
  listDecisionRevisions: vi.fn(),
  agentPreferences: vi.fn(),
  modelGuidanceForExecution: vi.fn(),
  softwareModuleEnabled: vi.fn(),
  listRunChanges: vi.fn(),
  listUndecidedStatements: vi.fn(),
}))

vi.mock('../../../db/index.js', () => ({
  prisma: {
    docsPage: {
      findMany: mocks.docsPageFindMany,
    },
    decisionReference: {
      findMany: mocks.decisionReferenceFindMany,
    },
    docsProjectConfig: {
      findFirst: mocks.docsProjectConfigFindFirst,
    },
    docsPolicy: {
      findMany: vi.fn().mockResolvedValue([]),
    },
    workItemDevelopmentLink: {
      findMany: vi.fn().mockResolvedValue([]),
    },
  },
}))

vi.mock('../docs.requirements.repository.js', () => ({
  ownerEntitiesForPaths: mocks.ownerEntitiesForPaths,
  ownersForPaths: mocks.ownersForPaths,
  runIsFeature: mocks.runIsFeature,
}))

vi.mock('../../preferences/index.js', () => ({
  resolveForProject: mocks.resolveForProject,
  agentPreferences: mocks.agentPreferences,
}))

vi.mock('../../tenants/index.js', () => ({
  resolveOrganizationId: mocks.resolveOrganizationId,
  resolveTenant: mocks.resolveTenant,
}))

vi.mock('../../software/index.js', () => ({
  softwareModuleEnabled: mocks.softwareModuleEnabled,
  listRunChanges: mocks.listRunChanges,
  listUndecidedStatements: mocks.listUndecidedStatements,
}))

vi.mock('../../issues/index.js', () => ({
  retrieve: mocks.retrieveIssue,
}))

vi.mock('../../comments/index.js', () => ({
  list: mocks.listComments,
}))

vi.mock('../../guidance/guidance.service.js', () => ({
  modelGuidanceForExecution: mocks.modelGuidanceForExecution,
}))

vi.mock('../../guidance/guidance.repository.js', () => ({
  retrieveRevision: vi.fn(),
  recordExposure: vi.fn(),
}))

vi.mock('../../delivery/delivery.service.js', () => ({
  requireDeliveryEnabled: mocks.requireDeliveryEnabled,
  resolveEnabledTenant: async () => ({
    data: { id: 'ten_1' },
    error: null,
  }),
  resolveRun: mocks.resolveRun,
}))

vi.mock('../../delivery/delivery.report-repository.js', () => ({
  latestFinalReportForBrief: mocks.latestFinalReportForBrief,
}))

vi.mock('../../delivery/delivery.repository.js', () => ({
  retrieveBrief: mocks.retrieveBrief,
  retrieveExecution: mocks.retrieveExecution,
  listStepsByRun: mocks.listStepsByRun,
  listBriefsByRun: mocks.listBriefsByRun,
  listDecisionsByRun: mocks.listDecisionsByRun,
  listDependenciesByRun: mocks.listDependenciesByRun,
  listCriteriaByIssue: mocks.listCriteriaByIssue,
  listChecksByRun: mocks.listChecksByRun,
  listBriefAttemptSummaries: mocks.listBriefAttemptSummaries,
  listReferencesToTarget: mocks.listReferencesToTarget,
  listDecisionsByScope: mocks.listDecisionsByScope,
  retrieveDecision: mocks.retrieveDecision,
  listDecisionRevisions: mocks.listDecisionRevisions,
  listBriefRevisions: vi.fn().mockResolvedValue([]),
  listBriefNotes: vi.fn().mockResolvedValue([]),
  listResumeNotes: vi.fn().mockResolvedValue([]),
  listBriefExecutions: vi.fn().mockResolvedValue([]),
  retrieveLatestReport: vi.fn().mockResolvedValue(null),
  listLiveBriefExecutions: vi.fn().mockResolvedValue([]),
  createExecutionNotice: vi.fn().mockResolvedValue(null),
}))

const {
  KNOWN_MAX_ENTITIES,
  KNOWN_MAX_PAGES_PER_ENTITY,
  formatKnown,
  knownForPaths,
} = await import('../docs.known.js')
const { getBriefContext, getExecutionContext } =
  await import('../../delivery/delivery.context-service.js')

const baseRunRow = {
  id: 'imprun_1',
  tenantId: 'ten_1',
  issueId: 'iss_1',
  projectId: 'prj_1',
  number: 1,
  title: 'Run 1',
  status: 'implementing',
  strategy: 'delegated',
  baseBranch: 'main',
  workingBranch: 'feature/known',
  targets: ['apps/api'],
  startedAt: 1700000000n,
  completedAt: null,
  createdByUserId: 'usr_1',
  sourceRef: null,
  planId: null,
  planRevisionId: null,
  harnessSessionId: null,
  executionPattern: 'delegated',
  baseRevision: null,
  result: null,
  completionSummary: null,
  docsStatus: null,
  trackingPolicySnapshot: null,
  reconciledAt: null,
  reconciledByExecutionId: null,
  reconciliationSourceRef: null,
  documentationEvidence: [],
  waitReason: null,
  waitExpectedUntil: null,
  createdAt: 1700000000n,
  updatedAt: 1700000000n,
}

const baseBriefRow = {
  id: 'brf_1',
  tenantId: 'ten_1',
  runId: 'imprun_1',
  stepId: null,
  phaseId: null,
  parentBriefId: null,
  authorExecutionId: null,
  key: '13a-known',
  title: 'What is known',
  kind: 'implementation',
  size: 'medium',
  bodyMarkdown: 'Implement What is known.',
  status: 'ready',
  scopePaths: ['apps/api/src/routes/invoices.routes.ts'],
  forbiddenPaths: [],
  recommendedCapability: null,
  snapshot: null,
  position: 1,
  createdAt: 1700000000n,
  updatedAt: 1700000000n,
}

const baseExecutionRow = {
  id: 'agex_1',
  tenantId: 'ten_1',
  runId: 'imprun_1',
  assignedIssueId: null,
  stepId: null,
  briefId: 'brf_1',
  briefRevisionId: null,
  parentExecutionId: null,
  delegationDepth: 0,
  harnessSessionId: 'hses_1',
  nativeRef: null,
  continuationOfExecutionId: null,
  continuationNote: null,
  sourceRef: null,
  modelProviderKey: null,
  gatewayProviderKey: null,
  role: 'implementer',
  harnessKey: 'codex',
  harnessVersion: null,
  routeKey: null,
  modelKey: null,
  rawModelIdentifier: null,
  reasoningEffort: null,
  rawReasoningEffort: null,
  reasoningCanonical: null,
  canonicalModelKey: null,
  modelFamily: null,
  modelDeveloperOrgKey: null,
  harnessOrgKey: null,
  controllerHarnessKey: null,
  runtimeConfiguration: null,
  status: 'running',
  startedAt: 1700000000n,
  finishedAt: null,
  exitCode: null,
  terminationReason: null,
  sessionOutcome: null,
  reportMarkdown: null,
  reportSummary: null,
  reportResult: null,
  accepted: false,
  acceptedAt: null,
  acceptedByUserId: null,
  acceptedByExecutionId: null,
  createdAt: 1700000000n,
  updatedAt: 1700000000n,
}

beforeEach(() => {
  vi.clearAllMocks()
  mocks.ownerEntitiesForPaths.mockResolvedValue([])
  mocks.docsPageFindMany.mockResolvedValue([])
  mocks.decisionReferenceFindMany.mockResolvedValue([])
  mocks.docsProjectConfigFindFirst.mockResolvedValue(null)
  mocks.ownersForPaths.mockResolvedValue([])
  mocks.runIsFeature.mockResolvedValue(false)
  mocks.resolveOrganizationId.mockResolvedValue('org_1')
  mocks.resolveForProject.mockResolvedValue([])
  mocks.agentPreferences.mockResolvedValue([])
  mocks.resolveTenant.mockResolvedValue({ id: 'ten_1' })
  mocks.requireDeliveryEnabled.mockResolvedValue(null)
  mocks.resolveRun.mockResolvedValue({ data: baseRunRow, error: null })
  mocks.retrieveIssue.mockResolvedValue({
    data: {
      id: 'iss_1',
      identifier: 'PROJ-1',
      title: 'Issue 1',
      description: 'Issue description',
    },
    error: null,
  })
  mocks.listComments.mockResolvedValue({
    data: { items: [] },
    error: null,
  })
  mocks.latestFinalReportForBrief.mockResolvedValue(null)
  mocks.retrieveBrief.mockResolvedValue(baseBriefRow)
  mocks.retrieveExecution.mockResolvedValue(baseExecutionRow)
  mocks.listStepsByRun.mockResolvedValue([])
  mocks.listBriefsByRun.mockResolvedValue([baseBriefRow])
  mocks.listDecisionsByRun.mockResolvedValue([])
  mocks.listDependenciesByRun.mockResolvedValue([])
  mocks.listCriteriaByIssue.mockResolvedValue([])
  mocks.listChecksByRun.mockResolvedValue([])
  mocks.listBriefAttemptSummaries.mockResolvedValue([])
  mocks.listReferencesToTarget.mockResolvedValue([])
  mocks.listDecisionsByScope.mockResolvedValue([])
  mocks.retrieveDecision.mockResolvedValue(null)
  mocks.listDecisionRevisions.mockResolvedValue([])
  mocks.modelGuidanceForExecution.mockResolvedValue({
    guidance: [],
    status: 'delivered',
  })
  mocks.softwareModuleEnabled.mockResolvedValue(true)
  mocks.listRunChanges.mockResolvedValue([])
  mocks.listUndecidedStatements.mockResolvedValue([])
})

describe('knownForPaths and formatKnown', () => {
  it('renders the three lines for an entity with two verified pages, one stale page, one governing Decision, and one undefined rule', async () => {
    mocks.ownerEntitiesForPaths.mockResolvedValue([
      {
        path: 'apps/api/src/modules/billing/invoices.ts',
        entityId: 'sent_billing',
        entityKey: 'billing',
        entityName: 'Billing',
        entityKind: 'module',
        docDepth: 'standard',
      },
    ])
    mocks.docsPageFindMany.mockResolvedValue([
      {
        id: 'dpg_1',
        entityId: 'sent_billing',
        unitKey: 'module:apps/api/billing',
        unitKind: 'module',
        unitStatus: 'verified',
        updatedAt: 300n,
        sections: [
          {
            key: 'fields',
            bodyMarkdown: '```json\n{"purpose":"Invoice lifecycle"}\n```',
          },
        ],
      },
      {
        id: 'dpg_2',
        entityId: 'sent_billing',
        unitKey: 'business-rule:refund-approval',
        unitKind: 'business-rule',
        unitStatus: 'verified',
        updatedAt: 200n,
        sections: [
          {
            key: 'fields',
            bodyMarkdown:
              '```json\n{"status":"undefined","rule":"Refunds over $500 require manager approval"}\n```',
          },
        ],
      },
      {
        id: 'dpg_3',
        entityId: 'sent_billing',
        unitKey: 'endpoint:apps/api/post-invoices',
        unitKind: 'endpoint',
        unitStatus: 'stale',
        updatedAt: 100n,
        sections: [],
      },
    ])
    mocks.decisionReferenceFindMany.mockResolvedValue([
      {
        targetId: 'sent_billing',
        decision: {
          id: 'dec_14',
          number: 14,
          title: 'Use integer cents for invoice totals',
          status: 'accepted',
        },
      },
    ])

    const known = await knownForPaths('ten_1', 'prj_1', [
      'apps/api/src/modules/billing/invoices.ts',
    ])

    expect(known).toEqual({
      entities: [
        {
          entityId: 'sent_billing',
          kind: 'module',
          name: 'Billing',
          pages: [
            {
              unitKey: 'module:apps/api/billing',
              kind: 'module',
              status: 'verified',
            },
            {
              unitKey: 'business-rule:refund-approval',
              kind: 'business-rule',
              status: 'verified',
            },
            {
              unitKey: 'endpoint:apps/api/post-invoices',
              kind: 'endpoint',
              status: 'stale',
            },
          ],
          pageCount: 3,
          decisions: [
            {
              id: 'dec_14',
              displayId: '#0014',
              title: 'Use integer cents for invoice totals',
            },
          ],
          undecided: ['Refunds over $500 require manager approval'],
        },
      ],
      truncated: false,
    })

    const formatted = formatKnown(known)
    expect(formatted).toBe(
      [
        '## What is known',
        '',
        'module Billing: 3 pages (2 verified, 1 stale). Read: module:apps/api/billing, business-rule:refund-approval.',
        'Governed by: #0014.',
        'Undecided here: Refunds over $500 require manager approval.',
      ].join('\n')
    )
  })

  it('caps at ten entities and sets truncated: true when twelve entities own paths', async () => {
    const matches = Array.from({ length: 12 }, (_, i) => ({
      path: `apps/api/src/mod-${i}/index.ts`,
      entityId: `sent_${i}`,
      entityKey: `mod-${i}`,
      entityName: `Module ${i}`,
      entityKind: 'module' as const,
      docDepth: 'standard' as const,
    }))
    // Give entity sent_11 two paths so it ranks first (most-owning first)
    matches.push({
      path: 'apps/api/src/mod-11/extra.ts',
      entityId: 'sent_11',
      entityKey: 'mod-11',
      entityName: 'Module 11',
      entityKind: 'module',
      docDepth: 'standard',
    })
    mocks.ownerEntitiesForPaths.mockResolvedValue(matches)

    const known = await knownForPaths(
      'ten_1',
      'prj_1',
      matches.map((m) => m.path)
    )

    expect(known.entities).toHaveLength(KNOWN_MAX_ENTITIES)
    expect(known.truncated).toBe(true)
    expect(known.entities[0]?.entityId).toBe('sent_11')
  })

  it('renders the empty-scope message when paths have no owning entity', async () => {
    mocks.ownerEntitiesForPaths.mockResolvedValue([])

    const known = await knownForPaths('ten_1', 'prj_1', [
      'apps/api/src/unowned/file.ts',
    ])

    expect(known).toEqual({ entities: [], truncated: false })
    expect(formatKnown(known)).toBe(
      [
        '## What is known',
        '',
        'Nothing is documented for these paths yet. The pages you write will be the first.',
      ].join('\n')
    )
  })

  it('never includes prose page body text in the result or formatted output', async () => {
    const sentinel = 'UNIQUE_PAGE_PROSE_BODY_SENTINEL_984127_NEVER_INCLUDE'
    mocks.ownerEntitiesForPaths.mockResolvedValue([
      {
        path: 'apps/api/src/modules/billing/invoices.ts',
        entityId: 'sent_billing',
        entityKey: 'billing',
        entityName: 'Billing',
        entityKind: 'module',
        docDepth: 'standard',
      },
    ])
    mocks.docsPageFindMany.mockResolvedValue([
      {
        id: 'dpg_1',
        entityId: 'sent_billing',
        unitKey: 'module:apps/api/billing',
        unitKind: 'module',
        unitStatus: 'verified',
        updatedAt: 300n,
        sections: [
          {
            key: 'purpose',
            bodyMarkdown: `Prose section with ${sentinel} that must never leak.`,
          },
          {
            key: 'fields',
            bodyMarkdown: JSON.stringify({
              purpose: `Structured purpose ${sentinel} that is not an undecided question.`,
              openQuestions: [
                'Should credit notes auto-apply to open invoices?',
              ],
            }),
          },
        ],
      },
    ])

    const known = await knownForPaths('ten_1', 'prj_1', [
      'apps/api/src/modules/billing/invoices.ts',
    ])
    const serialized = JSON.stringify(known)
    const formatted = formatKnown(known)

    expect(serialized).not.toContain(sentinel)
    expect(formatted).not.toContain(sentinel)
    expect(known.entities[0]?.undecided).toEqual([
      'Should credit notes auto-apply to open invoices?',
    ])
    expect(mocks.docsPageFindMany).toHaveBeenCalledWith(
      expect.objectContaining({
        select: expect.objectContaining({
          sections: {
            where: { key: 'fields' },
            select: { key: true, bodyMarkdown: true },
          },
        }),
      })
    )
    expect(KNOWN_MAX_PAGES_PER_ENTITY).toBe(8)
  })
})

describe('context integration', () => {
  it('places "What is known" before "Docs you must publish" in Brief context markdown', async () => {
    mocks.ownerEntitiesForPaths.mockResolvedValue([
      {
        path: 'apps/api/src/routes/invoices.routes.ts',
        entityId: 'sent_invoices',
        entityKey: 'invoices',
        entityName: 'Invoices',
        entityKind: 'service',
        docDepth: 'standard',
      },
    ])
    mocks.docsPageFindMany.mockResolvedValue([
      {
        id: 'dpg_inv',
        entityId: 'sent_invoices',
        unitKey: 'endpoint:apps/api/invoices',
        unitKind: 'endpoint',
        unitStatus: 'verified',
        updatedAt: 500n,
        sections: [],
      },
    ])

    const result = await getBriefContext('org_1', 'brf_1')
    expect(result.error).toBeNull()
    expect(result.data?.known).toEqual({
      entities: [
        {
          entityId: 'sent_invoices',
          kind: 'service',
          name: 'Invoices',
          pages: [
            {
              unitKey: 'endpoint:apps/api/invoices',
              kind: 'endpoint',
              status: 'verified',
            },
          ],
          pageCount: 1,
          decisions: [],
          undecided: [],
        },
      ],
      truncated: false,
    })

    const markdown = result.data?.markdown ?? ''
    const knownIndex = markdown.indexOf('## What is known')
    const docsIndex = markdown.indexOf(`## ${DOCS_MESSAGES.briefHeading}`)
    expect(knownIndex).toBeGreaterThanOrEqual(0)
    expect(docsIndex).toBeGreaterThan(knownIndex)
  })

  it('omits the known field and heading when the Documentation module is off', async () => {
    mocks.softwareModuleEnabled.mockResolvedValue(false)

    const briefResult = await getBriefContext('org_1', 'brf_1')
    expect(briefResult.error).toBeNull()
    expect(briefResult.data?.known).toBeUndefined()
    expect(briefResult.data?.markdown).not.toContain('## What is known')
    expect(mocks.ownerEntitiesForPaths).not.toHaveBeenCalled()

    const execResult = await getExecutionContext('org_1', 'agex_1')
    expect(execResult.error).toBeNull()
    expect(execResult.data?.known).toBeUndefined()
    expect(execResult.data?.markdown).not.toContain('## What is known')
  })

  it('computes Execution context known from the Brief scopePaths or the Run changed paths when no Brief is bound', async () => {
    mocks.ownerEntitiesForPaths.mockResolvedValue([
      {
        path: 'apps/api/src/routes/invoices.routes.ts',
        entityId: 'sent_invoices',
        entityKey: 'invoices',
        entityName: 'Invoices',
        entityKind: 'service',
        docDepth: 'standard',
      },
    ])

    const withBrief = await getExecutionContext('org_1', 'agex_1')
    expect(withBrief.error).toBeNull()
    expect(withBrief.data?.known?.entities).toHaveLength(1)
    expect(withBrief.data?.markdown).toContain('## What is known')
    expect(mocks.listRunChanges).not.toHaveBeenCalled()

    mocks.retrieveExecution.mockResolvedValueOnce({
      ...baseExecutionRow,
      briefId: null,
    })
    mocks.listRunChanges.mockResolvedValueOnce([
      {
        id: 'chg_1',
        changedPaths: [
          {
            path: 'apps/api/src/routes/invoices.routes.ts',
            oldPath: null,
            status: 'modified',
          },
        ],
      },
    ])

    const withoutBrief = await getExecutionContext('org_1', 'agex_1')
    expect(withoutBrief.error).toBeNull()
    expect(mocks.listRunChanges).toHaveBeenCalledWith('ten_1', 'imprun_1')
    expect(withoutBrief.data?.known?.entities[0]?.entityId).toBe(
      'sent_invoices'
    )
    expect(withoutBrief.data?.markdown).toContain('## What is known')
  })

  it('excludes archived pages when loading known entity pages', async () => {
    mocks.ownerEntitiesForPaths.mockResolvedValue([
      {
        path: 'apps/api/src/routes/invoices.routes.ts',
        entityId: 'sent_invoices',
        entityKey: 'invoices',
        entityName: 'Invoices',
        entityKind: 'service',
        docDepth: 'standard',
      },
    ])
    const storedPages = [
      {
        id: 'dpg_live',
        entityId: 'sent_invoices',
        unitKey: 'endpoint:apps/api/invoices',
        unitKind: 'endpoint',
        unitStatus: 'verified',
        archivedAt: null,
        updatedAt: 1700000000n,
        sections: [],
      },
      {
        id: 'dpg_archived',
        entityId: 'sent_invoices',
        unitKey: 'endpoint:apps/api/legacy-invoices',
        unitKind: 'endpoint',
        unitStatus: 'verified',
        archivedAt: new Date('2026-11-18T18:20:00.000Z'),
        updatedAt: 1700000001n,
        sections: [],
      },
    ]
    mocks.docsPageFindMany.mockImplementationOnce(
      async ({ where }: { where: { archivedAt?: unknown } }) =>
        where.archivedAt === null
          ? storedPages.filter((page) => page.archivedAt === null)
          : storedPages
    )
    mocks.decisionReferenceFindMany.mockResolvedValueOnce([])

    const known = await knownForPaths('ten_1', 'prj_1', [
      'apps/api/src/routes/invoices.routes.ts',
    ])
    expect(mocks.docsPageFindMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({
          lifecycle: 'active',
          archivedAt: null,
        }),
      })
    )
    expect(known.entities[0]?.pages.map((p) => p.unitKey)).toEqual([
      'endpoint:apps/api/invoices',
    ])
    expect(known.entities[0]?.pageCount).toBe(1)
  })

  it('reads undecided statements from SoftwareStatement for matched entities (Work item 6)', async () => {
    mocks.ownerEntitiesForPaths.mockResolvedValue([
      {
        path: 'apps/api/src/modules/billing/invoices.ts',
        entityId: 'sent_billing',
        entityKey: 'billing',
        entityName: 'Billing',
        entityKind: 'module',
        docDepth: 'documented',
      },
    ])
    mocks.docsPageFindMany.mockResolvedValue([
      {
        id: 'dpg_rule',
        entityId: 'sent_billing',
        unitKey: 'business-rule:refund-window',
        unitKind: 'business-rule',
        unitStatus: 'verified',
        updatedAt: 300n,
        sections: [{ key: 'fields', bodyMarkdown: '```json\n{}\n```' }],
      },
    ])
    mocks.listUndecidedStatements.mockResolvedValue([
      {
        id: 'swst_1',
        entityId: 'sent_billing',
        question: 'Should credit notes expire after 12 months?',
        statement: 'Credit notes expire after 12 months',
      },
      {
        id: 'swst_2',
        entityId: 'sent_billing',
        question: null,
        statement: 'Late fees apply after 30 days',
      },
    ])

    const known = await knownForPaths('ten_1', 'prj_1', [
      'apps/api/src/modules/billing/invoices.ts',
    ])
    expect(mocks.listUndecidedStatements).toHaveBeenCalledWith(
      'ten_1',
      'prj_1',
      { entityIds: ['sent_billing'], limit: 50 }
    )
    expect(known.entities[0]?.undecided).toEqual([
      'Should credit notes expire after 12 months?',
      'Late fees apply after 30 days',
    ])
    expect(formatKnown(known)).toContain(
      'Undecided here: Should credit notes expire after 12 months?; Late fees apply after 30 days.'
    )
  })
})
