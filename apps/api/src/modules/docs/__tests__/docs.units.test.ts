import { beforeEach, expect, it, vi } from 'vitest'
vi.mock('../../tenants/index.js', () => ({
  resolveTenant: vi.fn(async () => ({ id: 't' })),
}))
vi.mock('../../projects/index.js', () => ({
  resolveProject: vi.fn(async () => ({ id: 'p' })),
}))
const policyMock = vi.hoisted(() => ({ resolveDocsPolicy: vi.fn() }))
vi.mock('../docs.policy.js', () => policyMock)
vi.mock('../../preferences/index.js', () => ({
  resolveForProject: vi.fn(async () => ({ data: [], error: null })),
}))
vi.mock('../docs.requirements.repository.js', () => ({
  ownersForPaths: vi.fn(async () => []),
  resolutionsForRun: vi.fn(async () => new Map()),
  saveResolutions: vi.fn(async () => undefined),
  runIsFeature: vi.fn(async () => false),
}))
import * as requirementsRepository from '../docs.requirements.repository.js'
vi.mock('../docs.requirements.entities.js', () => ({
  entityCheck: vi.fn(async () => ({
    affectedEntities: [],
    requiredChanges: [],
    unrelatedGaps: { count: 0, items: [] },
    completionBlocked: false,
    boundPaths: new Set<string>(),
  })),
}))
vi.mock('../docs.units.repository.js', () => ({
  checkState: vi.fn(),
  writeBatch: vi.fn(),
  anchors: (value: unknown) => value ?? [],
}))
vi.mock('../../../db/index.js', () => ({
  prisma: {
    docsPage: { findMany: vi.fn(async () => []) },
    docsRevision: { findUnique: vi.fn(async () => null) },
  },
}))
vi.mock('../../delivery/delivery.attribution.js', () => ({
  resolveChangeRepository: vi.fn(async () => null),
}))
vi.mock('../../delivery/delivery.decision-references.js', () => ({
  listForTarget: vi.fn(async () => ({ data: [], error: null })),
  listPathsWithCodeReferences: vi.fn(
    async (_org: string, _repo: string, paths: string[]) => paths
  ),
}))
import { DOCS_MESSAGES } from '@876/projects/contracts'
import { effectiveDocsPolicy } from './docs.policy.fixture.js'
import * as repository from '../docs.units.repository.js'
import { prisma } from '../../../db/index.js'
import { resolveChangeRepository } from '../../delivery/delivery.attribution.js'
import { listForTarget } from '../../delivery/delivery.decision-references.js'
import {
  referencePublicationKinds,
  checkUnits,
  missingUnit,
  suggestedKind,
  writeUnits,
} from '../docs.units.js'

beforeEach(() => {
  vi.clearAllMocks()
  policyMock.resolveDocsPolicy.mockResolvedValue(effectiveDocsPolicy())
})
it('requires action on a page whose source was removed', async () => {
  vi.mocked(repository.checkState).mockResolvedValue({
    profile: null,
    repoWrites: false,
    pages: [
      {
        id: 'page_1',
        publishedRevisionId: 'rev_1',
        pendingRevisionId: '',
        entityId: null,
        unitKey: 'module:./thing',
        unitKind: 'module',
        title: 'Thing',
        unitStatus: 'verified',
        sourceAnchors: [{ path: 'src/thing.ts' }],
        fields: {},
      },
    ],
  })
  const result = await checkUnits('o', 'p', {
    paths: [{ path: 'src/thing.ts', status: 'deleted' }],
  })
  expect(result.data?.requirements).toEqual(
    expect.arrayContaining([
      expect.objectContaining({
        suggestedUnitKey: 'module:./thing',
        status: 'open',
        reason: 'source-removed',
      }),
    ])
  )
})
it('returns anchor coverage without bodies, detects stale hashes and templates only open kinds (a stale anchor reopens the module requirement)', async () => {
  vi.mocked(repository.checkState).mockResolvedValue({
    profile: null,
    repoWrites: false,
    pages: [
      {
        id: 'page_1',
        publishedRevisionId: 'rev_1',
        pendingRevisionId: 'rev_2',
        entityId: null,
        unitKey: 'module:./thing',
        unitKind: 'module',
        title: 'Thing',
        unitStatus: 'draft',
        sourceAnchors: [{ path: 'src/thing.ts', hash: 'old' }],
        fields: {},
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
    covered: [
      {
        path: 'src/thing.ts',
        units: [
          {
            stale: true,
            pageId: 'page_1',
            publishedRevisionId: 'rev_1',
            pendingRevisionId: 'rev_2',
          },
        ],
      },
    ],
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
      path: 'apps/billing-api/src/customers.routes.ts',
      entityKey: 'customers',
      entityKind: 'capability',
      entityName: 'Invoicing',
    },
  ])
  const result = await checkUnits('o', 'p', {
    paths: [
      { path: 'apps/billing-api/src/customers.routes.ts' },
      { path: 'apps/billing-api/src/services/late-fees.ts' },
    ],
  })
  expect(result.data!.owners).toHaveLength(1)
  expect(result.data!.requirements.slice(0, 2)).toMatchObject([
    {
      rule: 'http-route',
      tier: 'contract',
      status: 'open',
      suggestedUnitKey: 'endpoint:apps/billing-api/customers',
      entityKey: 'customers',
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
        id: 'page_late_fees',
        publishedRevisionId: null,
        pendingRevisionId: '',
        entityId: null,
        unitKey: 'business-rule:apps/billing-api/late-fees',
        unitKind: 'business-rule',
        title: 'Late fees',
        unitStatus: 'draft',
        sourceAnchors: [],
        fields: {
          purpose: 'Calculates late fees on overdue invoices.',
          rule: 'Charge 2% after 30 days overdue.',
          status: 'specified',
          triggers: ['invoice overdue'],
          inputs: [{ name: 'amount', type: 'number', source: 'invoice' }],
          outcome: 'Appends a late fee line item.',
          formula: 'amount * 0.02',
          examples: [{ inputs: '100', outcome: '2', why: '2% of 100' }],
          edgeCases: [{ case: 'zero balance', outcome: '0' }],
          enforcedAt: ['apps/billing-api/src/services/late-fees.ts#apply'],
          openQuestions: ['None'],
        },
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
    { path: 'apps/billing-api/src/customers.routes.ts' },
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
    .mockResolvedValueOnce({ published: [], errors: [], replayed: false })
    .mockResolvedValueOnce({ published: [], errors: [], replayed: true })
  expect((await writeUnits('o', 'p', input)).data?.replayed).toBe(false)
  expect((await writeUnits('o', 'p', input)).data?.replayed).toBe(true)
})

it('returns an accepted D03 code-path reference governing a path', async () => {
  vi.mocked(repository.checkState).mockResolvedValue({
    profile: null,
    repoWrites: false,
    pages: [],
  })
  vi.mocked(resolveChangeRepository).mockResolvedValueOnce({
    id: 'repo_1',
  } as never)
  vi.mocked(listForTarget).mockResolvedValueOnce({
    data: [
      {
        reference: {
          id: 'ref_1',
          tenantId: 't',
          decisionId: 'dec_1',
          targetType: 'code-path',
          targetId: 'repo_1:src/core.ts',
          targetBlockId: '',
          relation: 'governs',
          pinnedRevision: null,
          provenance: 'native',
          createdByUserId: null,
          createdByExecutionId: null,
          createdAt: 1000,
        },
        decision: {
          id: 'dec_1',
          displayId: 'D03',
          planKey: 'P01',
          title: 'Core Architecture',
          status: 'accepted',
          updatedAt: 1000,
        },
      },
    ] as never,
    error: null,
  })

  const result = await checkUnits('o', 'p', {
    paths: [{ path: 'src/core.ts' }],
  })

  expect(result.data?.decisions).toEqual([
    {
      path: 'src/core.ts',
      decisions: [
        {
          id: 'dec_1',
          displayId: 'D03',
          planKey: 'P01',
          title: 'Core Architecture',
          status: 'accepted',
        },
      ],
    },
  ])
})

it('lists a doc page with a stale section and a superseded linked Decision', async () => {
  vi.mocked(repository.checkState).mockResolvedValue({
    profile: null,
    repoWrites: false,
    pages: [],
  })
  vi.mocked(resolveChangeRepository).mockResolvedValueOnce(null)
  vi.mocked(prisma.docsPage.findMany).mockResolvedValueOnce([
    {
      id: 'page_1',
      title: 'Guide',
      publishedRevisionId: null,
      revisions: [],
      sections: [{ updatedAt: 50n }],
    },
  ] as never)
  vi.mocked(listForTarget).mockResolvedValueOnce({
    data: [
      {
        reference: {
          id: 'ref_2',
          tenantId: 't',
          decisionId: 'dec_2',
          targetType: 'doc',
          targetId: 'page_1',
          targetBlockId: '',
          relation: 'documents',
          pinnedRevision: null,
          provenance: 'native',
          createdByUserId: null,
          createdByExecutionId: null,
          createdAt: 1000,
        },
        decision: {
          id: 'dec_2',
          displayId: 'D03',
          planKey: 'P01',
          title: 'Guide Decision',
          status: 'superseded',
          updatedAt: 200,
        },
      },
    ] as never,
    error: null,
  })

  const result = await checkUnits('o', 'p', {
    paths: [],
  })

  expect(result.data?.staleFromDecisions).toEqual([
    {
      pageId: 'page_1',
      title: 'Guide',
      decisionIds: ['dec_2'],
      labels: ['P01/D03 Guide Decision [superseded]'],
    },
  ])
})

it('recovers gracefully with empty arrays when decision lookup fails', async () => {
  vi.mocked(repository.checkState).mockResolvedValue({
    profile: null,
    repoWrites: false,
    pages: [],
  })
  vi.mocked(resolveChangeRepository).mockRejectedValueOnce(
    new Error('DB failure')
  )

  const result = await checkUnits('o', 'p', {
    paths: [{ path: 'src/file.ts' }],
  })

  expect(result.error).toBeNull()
  expect(result.data?.decisions).toEqual([])
  expect(result.data?.staleFromDecisions).toEqual([])
})

it('returns depth basic and no path requirement when the project policy depth is basic, and templates by depth', async () => {
  policyMock.resolveDocsPolicy.mockResolvedValueOnce(
    effectiveDocsPolicy({ depth: 'basic' })
  )
  vi.mocked(repository.checkState).mockResolvedValue({
    profile: {
      ...profile,
      containers: [
        {
          path: '.',
          name: 'web',
          type: 'web-app',
          prototype: false,
          signals: [],
        },
      ],
    },
    repoWrites: false,
    pages: [
      {
        id: 'page_web',
        publishedRevisionId: null,
        pendingRevisionId: '',
        entityId: null,
        unitKey: 'overview:./web',
        unitKind: 'overview',
        title: 'Web',
        unitStatus: 'draft',
        sourceAnchors: [],
        fields: {},
      },
    ],
  })

  const result = await checkUnits('o', 'p', {
    paths: [
      { path: 'src/app/customers/page.tsx' },
      { path: 'src/server/routes/customers.ts' },
      { path: 'src/lib/late-fees.ts' },
    ],
  })

  expect(result.error).toBeNull()
  expect(result.data?.depth).toBe('basic')
  expect(result.data?.requirements).toEqual([])

  // When a feature-issue requirement is open at basic depth, its compact template uses basic depth
  policyMock.resolveDocsPolicy.mockResolvedValueOnce(
    effectiveDocsPolicy({ depth: 'basic' })
  )
  vi.mocked(requirementsRepository.runIsFeature).mockResolvedValueOnce(true)
  const featureRes = await checkUnits('o', 'p', {
    runId: 'run_feat',
    paths: [{ path: 'src/lib/late-fees.ts' }],
  })
  expect(featureRes.data?.depth).toBe('basic')
  expect(featureRes.data?.requirements.map((r) => r.rule)).toEqual([
    'feature-issue',
  ])
  expect(featureRes.data?.templates.feature).not.toContain('preconditions')
  expect(featureRes.data?.templates.feature).toContain('purpose')
})

it('evaluates feature required fields across basic, standard, and extensive depths', async () => {
  const { evaluateRequirements } = await import('../docs.requirements.js')
  const featureReq = {
    id: 'feature-issue:feature:apps/billing-api/late-fees',
    rule: 'feature-issue',
    tier: 'behaviour' as const,
    kind: 'feature' as const,
    label: 'Feature delivered',
    requires: 'Publish or update the feature page.',
    paths: ['apps/billing-api/src/services/late-fees.ts'],
    suggestedUnitKey: 'feature:apps/billing-api/late-fees',
    entityKey: 'late-fees',
    container: 'apps/billing-api',
  }

  // Without behaviour: open with state incomplete at every depth
  const withoutBehaviour = {
    unitKey: 'feature:apps/billing-api/late-fees',
    unitKind: 'feature',
    unitStatus: 'draft',
    anchoredPaths: new Set(['apps/billing-api/src/services/late-fees.ts']),
    fields: {
      purpose: 'Late fee calculation',
      actors: ['billing'],
      entryPoints: ['POST /invoices/late-fees'],
    },
  }
  for (const depth of ['basic', 'standard', 'extensive'] as const) {
    const [evaluated] = evaluateRequirements(
      [featureReq],
      [withoutBehaviour],
      () => true,
      depth
    )
    expect(evaluated).toMatchObject({
      status: 'open',
      state: 'incomplete',
    })
    expect(evaluated.missingFields).toContain('behaviour')
  }

  // With basic + standard fields, without checkItWorks: satisfied at standard, incomplete at extensive
  const withStandardFields = {
    ...withoutBehaviour,
    fields: {
      purpose: 'Late fee calculation',
      actors: ['billing'],
      entryPoints: ['POST /invoices/late-fees'],
      preconditions: ['Invoice is past due'],
      behaviour: ['Computes 2% fee', 'Adds line item'],
      options: [
        {
          name: 'gracePeriod',
          values: 'days',
          default: '30',
          effect: 'Delays fee',
        },
      ],
      businessRules: ['business-rule:apps/billing-api/late-fees'],
      permissions: ['billing.manage'],
      effects: ['Creates invoice line item'],
      failures: [{ when: 'Invoice locked', whatHappens: '409' }],
      dependsOn: ['database'],
      limits: ['Applies once per billing cycle'],
    },
  }
  const [atStandard] = evaluateRequirements(
    [featureReq],
    [withStandardFields],
    () => true,
    'standard'
  )
  expect(atStandard).toMatchObject({
    status: 'satisfied',
  })

  const [atExtensive] = evaluateRequirements(
    [featureReq],
    [withStandardFields],
    () => true,
    'extensive'
  )
  expect(atExtensive).toMatchObject({
    status: 'open',
    state: 'incomplete',
    missingFields: ['variants', 'related', 'checkItWorks', 'examples'],
  })
})

it("owes one update of the owning entity's existing page for two of its files (D11)", async () => {
  vi.mocked(repository.checkState).mockResolvedValue({
    ...emptyState,
    pages: [
      {
        id: 'page_refunds',
        publishedRevisionId: 'rev_refunds',
        pendingRevisionId: '',
        unitKey: 'business-rule:apps/billing-api/how-refunds-work',
        unitKind: 'business-rule',
        title: 'How refunds work',
        unitStatus: 'verified',
        sourceAnchors: [],
        entityId: 'ent_refunds',
        fields: {},
      },
    ],
  })
  vi.mocked(requirementsRepository.ownersForPaths).mockResolvedValue([
    {
      entityId: 'ent_refunds',
      path: 'apps/billing-api/src/refunds/refund.service.ts',
      entityKey: 'refunds',
      entityKind: 'capability',
      entityName: 'Refunds',
    },
    {
      entityId: 'ent_refunds',
      path: 'apps/billing-api/src/refunds/refund.repository.ts',
      entityKey: 'refunds',
      entityKind: 'capability',
      entityName: 'Refunds',
    },
  ])
  const result = await checkUnits('o', 'p', {
    paths: [
      { path: 'apps/billing-api/src/refunds/refund.service.ts' },
      { path: 'apps/billing-api/src/refunds/refund.repository.ts' },
    ],
  })
  const rules = result.data!.requirements.filter(
    (r) => r.kind === 'business-rule'
  )
  expect(rules).toHaveLength(1)
  expect(rules[0]).toMatchObject({
    rule: 'money',
    suggestedUnitKey: 'business-rule:apps/billing-api/how-refunds-work',
    entityKey: 'refunds',
  })
})

it('provisions the reference publications a docs.write batch writes into (D09)', () => {
  expect(
    referencePublicationKinds(['sdk-method', 'type', 'endpoint', 'how-to'])
  ).toEqual(['sdk-reference', 'api-reference'])
})
