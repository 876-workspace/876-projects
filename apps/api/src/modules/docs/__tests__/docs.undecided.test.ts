import { beforeEach, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => ({
  tenant: vi.fn(),
  project: vi.fn(),
  pages: vi.fn(),
  reports: vi.fn(),
  decisions: vi.fn(),
  runs: vi.fn(),
  create: vi.fn(),
  retrieve: vi.fn(),
  reference: vi.fn(),
  statements: vi.fn(),
  canReadProject: vi.fn(),
  canWriteProject: vi.fn(),
}))
vi.mock('../../delivery/index.js', () => ({ createDecision: mocks.create }))
vi.mock('../../delivery/delivery.plan-service.js', () => ({
  retrieveDecision: mocks.retrieve,
}))
vi.mock('../../delivery/delivery.decision-references.js', () => ({
  updateDecisionReferences: mocks.reference,
}))
vi.mock('../../software/index.js', () => ({
  listUndecidedStatements: mocks.statements,
  canReadProject: mocks.canReadProject,
  canWriteProject: mocks.canWriteProject,
}))
vi.mock('../../tenants/index.js', () => ({ resolveTenant: mocks.tenant }))
vi.mock('../../projects/index.js', () => ({ resolveProject: mocks.project }))
vi.mock('../docs.undecided.repository.js', () => ({
  listUnitPagesWithFields: mocks.pages,
  listDocumentationReports: mocks.reports,
  listDecisionsFromItems: mocks.decisions,
  listLastPublishingRuns: mocks.runs,
}))

import {
  proposeDecision,
  undecided,
  undecidedItemId,
  undecidedSourceRef,
} from '../docs.undecided.js'

const fields = (value: Record<string, unknown>) => [
  { bodyMarkdown: JSON.stringify(value) },
]

const rulePage = {
  id: 'p-rule',
  unitKey: 'rule:refunds',
  unitKind: 'business-rule',
  title: 'Refunds',
  entityId: 'ent1',
  sourceReferences: ['src/refunds.ts'],
  updatedAt: 100n,
  sections: fields({ rule: 'Refunds after 30 days', status: 'undefined' }),
}
const questionPage = {
  id: 'p-feature',
  unitKey: 'feature:invoices',
  unitKind: 'feature',
  title: 'Invoices',
  entityId: 'ent2',
  sourceReferences: [],
  updatedAt: 200n,
  sections: fields({ openQuestions: ['Who may void?', 'Is tax rounded?'] }),
}
const report = {
  id: 'rep1',
  execution: { runId: 'run-report' },
  finalizedAt: 300n,
  bodyMarkdown: '## Outcome\nDone.\n\n## Questions for a person\n- Keep PDF?\n',
}

beforeEach(() => {
  vi.resetAllMocks()
  mocks.tenant.mockResolvedValue({ id: 'tenant' })
  mocks.project.mockResolvedValue({ id: 'project' })
  mocks.pages.mockResolvedValue([questionPage, rulePage])
  mocks.reports.mockResolvedValue([report])
  mocks.decisions.mockResolvedValue([])
  mocks.runs.mockResolvedValue(new Map([['p-rule', 'run-rule']]))
  mocks.create.mockResolvedValue({ data: { id: 'dec-new' }, error: null })
  mocks.retrieve.mockResolvedValue({ data: { id: 'd1' }, error: null })
  mocks.reference.mockResolvedValue({ data: {}, error: null })
  mocks.statements.mockResolvedValue([])
  mocks.canReadProject.mockResolvedValue(true)
  mocks.canWriteProject.mockResolvedValue({ ok: true })
})

describe('Docs undecided', () => {
  it('lists undefined rules, open questions, then report questions', async () => {
    const result = await undecided('org', 'proj', {})
    expect(result.error).toBeNull()
    expect(
      result.data!.items.map((item) => [item.source, item.question])
    ).toEqual([
      ['undefined-rule', 'Refunds after 30 days'],
      ['open-question', 'Who may void?'],
      ['open-question', 'Is tax rounded?'],
      ['report-question', 'Keep PDF?'],
    ])
    expect(result.data!.items[0]).toMatchObject({
      behaviour: 'Refunds after 30 days',
      entityId: 'ent1',
      sourcePath: 'src/refunds.ts',
      pageKey: 'rule:refunds',
    })
  })

  it('shows the proposed Decision, and drops an accepted one', async () => {
    const ruleId = undecidedItemId('p-rule', 'Refunds after 30 days')
    const questionId = undecidedItemId('p-feature', 'Who may void?')
    mocks.decisions.mockResolvedValue([
      { id: 'd1', sourceRef: undecidedSourceRef(ruleId), status: 'proposed' },
      {
        id: 'd2',
        sourceRef: undecidedSourceRef(questionId),
        status: 'accepted',
      },
    ])
    const { data } = await undecided('org', 'proj', {})
    expect(data!.items.find((item) => item.id === ruleId)).toMatchObject({
      proposedDecisionId: 'd1',
    })
    expect(data!.items.some((item) => item.id === questionId)).toBe(false)
  })

  it('ignores a rejected Decision and pages with a cursor', async () => {
    const ruleId = undecidedItemId('p-rule', 'Refunds after 30 days')
    mocks.decisions.mockResolvedValue([
      { id: 'd1', sourceRef: undecidedSourceRef(ruleId), status: 'rejected' },
    ])
    const first = await undecided('org', 'proj', { limit: 2 })
    expect(first.data!.items[0]!.proposedDecisionId).toBeNull()
    expect(first.data!.hasMore).toBe(true)
    const second = await undecided('org', 'proj', {
      limit: 2,
      startingAfter: first.data!.nextCursor!,
    })
    expect(second.data!.items.map((item) => item.question)).toEqual([
      'Is tax rounded?',
      'Keep PDF?',
    ])
    expect(second.data!.hasMore).toBe(false)
  })

  it('returns the project error when the project is unknown', async () => {
    mocks.project.mockResolvedValue(null)
    const result = await undecided('org', 'missing', {})
    expect(result.data).toBeNull()
    expect(result.error).not.toBeNull()
  })

  it('proposes one Decision from guidance text, scoped to the page Run, with a governs reference', async () => {
    const id = undecidedItemId('p-rule', 'Refunds after 30 days')
    const result = await proposeDecision('org', 'proj', id, {
      actorUserId: 'usr',
      verifiedPersonId: 'usr',
    })
    expect(result).toMatchObject({ error: null, created: true })
    expect(mocks.create).toHaveBeenCalledWith(
      'org',
      'run-rule',
      expect.objectContaining({
        title: 'Decide: Refunds after 30 days',
        bodyMarkdown:
          'The code currently does this: Refunds after 30 days. No person stated it. Source: src/refunds.ts.\n\nRefunds after 30 days',
        status: 'proposed',
        sourceRef: undecidedSourceRef(id),
      }),
      { actorUserId: 'usr', verifiedPersonId: 'usr' }
    )
    expect(mocks.reference).toHaveBeenCalledWith(
      'org',
      'dec-new',
      {
        add: [
          {
            targetType: 'software-entity',
            targetId: 'ent1',
            relation: 'governs',
          },
        ],
      },
      { userId: 'usr', executionId: null }
    )
  })

  it('returns the existing Decision and creates nothing on a second call', async () => {
    const id = undecidedItemId('p-rule', 'Refunds after 30 days')
    mocks.decisions.mockResolvedValue([
      { id: 'd1', sourceRef: undecidedSourceRef(id), status: 'proposed' },
    ])
    const result = await proposeDecision('org', 'proj', id, { verifiedPersonId: null })
    expect(result).toMatchObject({
      error: null,
      created: false,
      data: { id: 'd1' },
    })
    expect(mocks.create).not.toHaveBeenCalled()
  })

  it('uses the Run of a documentation report for a report question', async () => {
    const id = undecidedItemId('rep1', 'Keep PDF?')
    await proposeDecision('org', 'proj', id, { verifiedPersonId: null })
    expect(mocks.create.mock.calls[0]![1]).toBe('run-report')
    expect(mocks.reference).not.toHaveBeenCalled()
  })

  it('refuses an item with no Run to attach to', async () => {
    const id = undecidedItemId('p-feature', 'Who may void?')
    const result = await proposeDecision('org', 'proj', id, { verifiedPersonId: null })
    expect(result.data).toBeNull()
    expect(result.error).toMatchObject({
      code: 'projects/invalid-request',
      description: 'No Run to attach a decision to.',
    })
    expect(mocks.create).not.toHaveBeenCalled()
  })

  it('returns the Decision route error when creating is refused', async () => {
    mocks.create.mockResolvedValue({
      data: null,
      error: { code: 'projects/forbidden' },
    })
    const id = undecidedItemId('p-rule', 'Refunds after 30 days')
    const result = await proposeDecision('org', 'proj', id, { verifiedPersonId: null })
    expect(result.error).toMatchObject({ code: 'projects/forbidden' })
  })

  it('does not offer an item whose Decision was accepted', async () => {
    const id = undecidedItemId('p-rule', 'Refunds after 30 days')
    mocks.decisions.mockResolvedValue([
      { id: 'd1', sourceRef: undecidedSourceRef(id), status: 'accepted' },
    ])
    const result = await proposeDecision('org', 'proj', id, { verifiedPersonId: null })
    expect(result.error).toMatchObject({ code: 'projects/invalid-request' })
  })

  it('reads undecided statements, ranks riskier rules first, deduplicates with legacy fields, and hides private projects', async () => {
    mocks.pages.mockResolvedValue([
      {
        ...rulePage,
        sections: fields({}),
      },
    ])
    mocks.reports.mockResolvedValue([])
    mocks.statements.mockResolvedValue([
      {
        id: 'swst_low',
        entityId: 'ent1',
        kind: 'rule',
        statement: 'Low risk rule',
        intent: 'undecided',
        observed: 'unknown',
        observedText: null,
        risk: 'low',
        question: null,
        recommendedAnswer: null,
        decisionId: null,
        updatedAt: 500n,
      },
      {
        id: 'swst_crit',
        entityId: 'ent1',
        kind: 'rule',
        statement: 'Tax rounding on credit notes',
        intent: 'undecided',
        observed: 'matches',
        observedText: 'Rounds half-up',
        risk: 'critical',
        question: 'Should credit notes round half-up?',
        recommendedAnswer: 'Round half-up per EU VAT rules.',
        decisionId: null,
        updatedAt: 100n,
      },
      {
        id: 'swst_q',
        entityId: 'ent_other',
        kind: 'unknown',
        statement: 'Keep legacy export?',
        intent: 'undecided',
        observed: 'unknown',
        observedText: null,
        risk: 'high',
        question: 'Keep legacy export?',
        recommendedAnswer: 'Drop after June.',
        decisionId: 'dec_prop',
        updatedAt: 200n,
      },
    ])

    const result = await undecided('org', 'proj', {})
    expect(result.error).toBeNull()
    expect(mocks.statements).toHaveBeenCalledWith('tenant', 'project')
    expect(result.data!.items).toEqual([
      expect.objectContaining({
        source: 'undefined-rule',
        question: 'Should credit notes round half-up?',
        behaviour: 'Rounds half-up',
        statementId: 'swst_crit',
        recommendedAnswer: 'Round half-up per EU VAT rules.',
        risk: 'critical',
        pageKey: 'rule:refunds',
        runId: 'run-rule',
      }),
      expect.objectContaining({
        source: 'undefined-rule',
        question: 'Low risk rule',
        statementId: 'swst_low',
        risk: 'low',
      }),
      expect.objectContaining({
        source: 'open-question',
        question: 'Keep legacy export?',
        statementId: 'swst_q',
        recommendedAnswer: 'Drop after June.',
        risk: 'high',
        proposedDecisionId: 'dec_prop',
        pageKey: null,
      }),
    ])

    mocks.project.mockResolvedValue({
      id: 'project',
      tenantId: 'tenant',
      visibility: 'private',
    })
    mocks.canReadProject.mockResolvedValue(false)
    const denied = await undecided(
      'org',
      'proj',
      {},
      {
        kind: 'person',
        userId: 'usr_outsider',
        executionId: null,
        delegatedProjectId: null,
      }
    )
    expect(denied.data).toBeNull()
    expect(denied.error?.code).toBe('projects/project-not-found')
  })

  it('checks write access on an organization-visible project too, so a viewer cannot propose (S4)', async () => {
    mocks.project.mockResolvedValue({
      id: 'project',
      tenantId: 'tenant',
      visibility: 'organization',
    })
    mocks.canWriteProject.mockResolvedValue({
      ok: false,
      error: { code: 'projects/forbidden', httpStatus: 403 },
    })
    const result = await proposeDecision('org', 'proj', 'item', {
      verifiedPersonId: 'usr_viewer',
      actor: {
        kind: 'person',
        userId: 'usr_viewer',
        executionId: null,
        delegatedProjectId: null,
      },
    })
    expect(result.data).toBeNull()
    expect(result.error?.code).toBe('projects/forbidden')
    expect(mocks.canWriteProject).toHaveBeenCalled()
    expect(mocks.create).not.toHaveBeenCalled()
  })
})
