import { beforeEach, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => ({
  softwareStatement: {
    findUnique: vi.fn(),
    create: vi.fn(),
    update: vi.fn(),
  },
  softwareStatementRevision: {
    create: vi.fn(),
  },
  activityEvent: {
    create: vi.fn(),
  },
  docsPage: {
    findMany: vi.fn(),
  },
  docsSection: {
    update: vi.fn(),
  },
  docsRevisionSection: {
    update: vi.fn(),
  },
  $transaction: vi.fn(),
}))

vi.mock('../../db/index.js', () => ({
  prisma: {
    docsPage: mocks.docsPage,
    docsSection: mocks.docsSection,
    softwareStatement: mocks.softwareStatement,
    softwareStatementRevision: mocks.softwareStatementRevision,
    activityEvent: mocks.activityEvent,
    $transaction: mocks.$transaction,
  },
}))

import {
  renderBusinessRuleFieldsFromStatements,
  stripBusinessRuleStatementFields,
  syncBusinessRulePageStatements,
} from './knowledge.statements.js'
import { migrateBusinessRulePagesToStatements } from '../docs/docs.units.repository.js'

const makeTx = () =>
  ({
    softwareStatement: mocks.softwareStatement,
    softwareStatementRevision: mocks.softwareStatementRevision,
    activityEvent: mocks.activityEvent,
    docsSection: mocks.docsSection,
    docsRevisionSection: mocks.docsRevisionSection,
  }) as never

beforeEach(() => {
  vi.clearAllMocks()
  mocks.$transaction.mockImplementation(async (fn: (tx: unknown) => unknown) =>
    fn(makeTx())
  )
  mocks.softwareStatement.findUnique.mockResolvedValue(null)
  mocks.softwareStatement.create.mockImplementation(
    async ({ data }: { data: Record<string, unknown> }) => data
  )
  mocks.softwareStatement.update.mockImplementation(
    async ({ data }: { data: Record<string, unknown> }) => ({
      id: 'swst_existing',
      ...data,
    })
  )
  mocks.softwareStatementRevision.create.mockResolvedValue({})
  mocks.activityEvent.create.mockResolvedValue({})
  mocks.docsSection.update.mockResolvedValue({})
  mocks.docsRevisionSection.update.mockResolvedValue({})
})

describe('business-rule pages single home (D15 / Work item 6)', () => {
  it('strips rule, status, and openQuestions from stored fields while preserving other structured fields', () => {
    expect(
      stripBusinessRuleStatementFields({
        rule: 'Refunds expire after 30 days',
        status: 'specified',
        openQuestions: ['What about EU customers?'],
        appliesTo: 'Invoices',
        exceptions: 'Enterprise contracts',
      })
    ).toEqual({
      appliesTo: 'Invoices',
      exceptions: 'Enterprise contracts',
    })
  })

  it('syncs rule fact and open questions into statements, never overwrites person-agreed rules, and renders fields back from statements', async () => {
    const created: Array<Record<string, unknown>> = []
    mocks.softwareStatement.create.mockImplementation(
      async ({ data }: { data: Record<string, unknown> }) => {
        created.push(data)
        return data
      }
    )

    await syncBusinessRulePageStatements(makeTx(), {
      tenantId: 'ten_1',
      projectId: 'prj_1',
      entityId: 'swent_1',
      unitKey: 'business-rule:refund-window',
      title: 'Refund window',
      fields: {
        rule: 'Refunds are allowed within 30 days.',
        status: 'undefined',
        openQuestions: ['Do partial refunds extend the window?', 'none'],
      },
      executionId: 'agex_1',
      at: 1700000000n,
    })

    expect(created).toHaveLength(2)
    expect(created[0]).toMatchObject({
      kind: 'rule',
      key: 'refund-window',
      statement: 'Refunds are allowed within 30 days.',
      intent: 'undecided',
      observed: 'unknown',
      createdByExecutionId: 'agex_1',
    })
    expect(created[1]).toMatchObject({
      kind: 'unknown',
      question: 'Do partial refunds extend the window?',
      intent: 'undecided',
    })
    expect(typeof created[1]!.recommendedAnswer).toBe('string')
    expect((created[1]!.recommendedAnswer as string).length).toBeGreaterThan(0)

    const rendered = renderBusinessRuleFieldsFromStatements(
      { appliesTo: 'Invoices' },
      [
        {
          object: 'projects.software-statement',
          id: 'swst_1',
          projectId: 'prj_1',
          entityId: 'swent_1',
          key: 'refund-window',
          kind: 'rule',
          title: 'Refund window',
          statement: 'Refunds are allowed within 14 days.',
          why: null,
          scope: 'organization',
          intent: 'agreed',
          observed: 'matches',
          observedText: null,
          observedCommit: null,
          risk: 'high',
          question: null,
          recommendedAnswer: null,
          answeredByUserId: 'usr_1',
          answeredAt: 100,
          reviewedByUserId: null,
          reviewedAt: null,
          decisionId: null,
          issueId: null,
          revision: 2,
          facts: {
            agreed: 'agreed',
            observed: 'matches',
            verified: true,
            reviewed: false,
          },
          createdAt: 100,
          updatedAt: 200,
        },
        {
          object: 'projects.software-statement',
          id: 'swst_q1',
          projectId: 'prj_1',
          entityId: 'swent_1',
          key: 'q-1',
          kind: 'unknown',
          title: 'Do partial refunds extend the window?',
          statement: 'Do partial refunds extend the window?',
          why: null,
          scope: 'organization',
          intent: 'undecided',
          observed: 'unknown',
          observedText: null,
          observedCommit: null,
          risk: 'low',
          question: 'Do partial refunds extend the window?',
          recommendedAnswer: 'No.',
          answeredByUserId: null,
          answeredAt: null,
          reviewedByUserId: null,
          reviewedAt: null,
          decisionId: null,
          issueId: null,
          revision: 1,
          facts: {
            agreed: 'undecided',
            observed: 'unknown',
            verified: false,
            reviewed: false,
          },
          createdAt: 100,
          updatedAt: 100,
        },
      ]
    )

    expect(rendered).toEqual({
      appliesTo: 'Invoices',
      rule: 'Refunds are allowed within 14 days.',
      status: 'specified',
      openQuestions: ['Do partial refunds extend the window?'],
    })

    // Person-agreed statement must NOT be overwritten when a page is re-synced.
    mocks.softwareStatement.findUnique.mockResolvedValueOnce({
      id: 'swst_1',
      key: 'refund-window',
      kind: 'rule',
      title: 'Refund window',
      statement: 'Refunds are allowed within 14 days.',
      intent: 'agreed',
      observed: 'matches',
      revision: 2,
    })
    await syncBusinessRulePageStatements(makeTx(), {
      tenantId: 'ten_1',
      projectId: 'prj_1',
      entityId: 'swent_1',
      unitKey: 'business-rule:refund-window',
      title: 'Refund window',
      fields: {
        rule: 'Agent attempts to overwrite agreed rule',
        status: 'observed',
      },
      executionId: 'agex_2',
      at: 1700000100n,
    })
    expect(mocks.softwareStatement.update).not.toHaveBeenCalled()
  })

  it('migrates legacy business-rule page fields into statements and strips duplicated JSON fields', async () => {
    mocks.docsPage.findMany.mockResolvedValue([
      {
        id: 'dpg_1',
        entityId: 'swent_1',
        unitKey: 'business-rule:late-fees',
        key: 'business-rule-late-fees',
        title: 'Late fees',
        sections: [
          {
            id: 'dsec_1',
            bodyMarkdown:
              '```json\n{"appliesTo":"Invoices","rule":"5% fee after 30 days","status":"observed","openQuestions":["Grace period?"]}\n```',
          },
        ],
        revisions: [
          {
            sections: [
              {
                id: 'drs_1',
                bodyMarkdown:
                  '```json\n{"appliesTo":"Invoices","rule":"6% fee","status":"observed"}\n```',
              },
            ],
          },
        ],
      },
      {
        id: 'dpg_2',
        entityId: 'swent_2',
        unitKey: 'business-rule:already-migrated',
        key: 'business-rule-already-migrated',
        title: 'Already migrated',
        sections: [
          {
            id: 'dsec_2',
            bodyMarkdown: '```json\n{"appliesTo":"Quotes"}\n```',
          },
        ],
      },
    ])

    const summary = await migrateBusinessRulePagesToStatements('ten_1', 'prj_1')
    // The pending draft's `fields` section is stripped too (checkState reads it first).
    expect(mocks.docsRevisionSection.update).toHaveBeenCalledWith({
      where: { id: 'drs_1' },
      data: {
        bodyMarkdown: '```json\n{\n  "appliesTo": "Invoices"\n}\n```',
      },
    })
    expect(summary).toEqual({ pagesScanned: 2, pagesMigrated: 1 })
    expect(mocks.softwareStatement.create).toHaveBeenCalledTimes(2)
    expect(mocks.docsSection.update).toHaveBeenCalledWith({
      where: { id: 'dsec_1' },
      data: expect.objectContaining({
        bodyMarkdown: '```json\n{\n  "appliesTo": "Invoices"\n}\n```',
      }),
    })
  })
})
