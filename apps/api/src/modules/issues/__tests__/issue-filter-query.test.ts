import {
  createIssueFilter,
  type IssueFilterCondition,
} from '@876/projects/contracts'
import { describe, expect, it } from 'vitest'

import {
  blockedIssueWhere,
  issueFilterToPrismaWhere,
} from '../issue-filter-query.js'
import {
  ACCEPTED_EVIDENCE,
  DEPLOYED_EVIDENCE,
  MERGED_EVIDENCE,
} from '../issue-dependency-satisfaction.js'
import { buildWhereClause } from '../issues.repository.js'

function condition(
  overrides: Partial<IssueFilterCondition>
): IssueFilterCondition {
  return {
    kind: 'condition',
    field: 'status',
    operator: 'is',
    value: 'todo',
    ...overrides,
  }
}

function whereFor(
  child: IssueFilterCondition,
  tenant = 'tnt_1'
): Record<string, unknown> {
  return issueFilterToPrismaWhere(tenant, createIssueFilter([child])) as Record<
    string,
    unknown
  >
}

function firstChild(where: Record<string, unknown>): Record<string, unknown> {
  const and = where.AND as Record<string, unknown>[]
  return and[0]!
}

describe('issueFilterToPrismaWhere', () => {
  it('translates workflow state keys and IDs', () => {
    expect(
      whereFor(condition({ field: 'status', value: 'in-progress' }))
    ).toEqual({ AND: [{ status: { in: ['in-progress'] } }] })
    expect(
      whereFor(
        condition({
          field: 'status',
          operator: 'isAnyOf',
          value: ['todo', 'wfs_1'],
        })
      )
    ).toEqual({
      AND: [
        {
          OR: [
            { status: { in: ['todo'] } },
            { workflowStateId: { in: ['wfs_1'] } },
          ],
        },
      ],
    })
    expect(
      whereFor(condition({ field: 'status', operator: 'isNot', value: 'done' }))
    ).toEqual({ AND: [{ NOT: { status: { in: ['done'] } } }] })
  })

  it('translates priority and non-nullable selects', () => {
    expect(
      whereFor(
        condition({ field: 'priority', operator: 'isAnyOf', value: ['urgent'] })
      )
    ).toEqual({ AND: [{ priority: { in: ['urgent'] } }] })
    expect(
      whereFor(
        condition({
          field: 'priority',
          operator: 'isNoneOf',
          value: ['low', 'none'],
        })
      )
    ).toEqual({ AND: [{ priority: { notIn: ['low', 'none'] } }] })
  })

  it.each([
    ['assignee', 'assigneeUserId'],
    ['creator', 'creatorUserId'],
    ['team', 'teamId'],
    ['goal', 'goalId'],
    ['cycle', 'cycleId'],
    ['release', 'releaseId'],
  ] as const)('excludes null from positive %s matches', (field, column) => {
    expect(
      whereFor(
        condition({ field, operator: 'isAnyOf', value: ['x', 'y'] })
      )
    ).toEqual({ AND: [{ [column]: { in: ['x', 'y'] } }] })
  })

  it('keeps nullable selects including empty rows in isNot/isNoneOf', () => {
    expect(
      whereFor(
        condition({ field: 'assignee', operator: 'isNot', value: 'user_1' })
      )
    ).toEqual({
      AND: [
        {
          OR: [{ assigneeUserId: null }, { assigneeUserId: { not: 'user_1' } }],
        },
      ],
    })
    expect(
      whereFor(condition({ field: 'assignee', operator: 'isEmpty' }))
    ).toEqual({ AND: [{ assigneeUserId: null }] })
    expect(
      whereFor(condition({ field: 'creator', operator: 'isNotEmpty' }))
    ).toEqual({ AND: [{ creatorUserId: { not: null } }] })
  })

  it('resolves project references by id or key', () => {
    expect(whereFor(condition({ field: 'project', value: 'prj_1' }))).toEqual({
      AND: [{ projectId: 'prj_1' }],
    })
    expect(whereFor(condition({ field: 'project', value: 'CONSOLE' }))).toEqual(
      {
        AND: [
          {
            project: {
              key: { equals: 'CONSOLE', mode: 'insensitive' },
            },
          },
        ],
      }
    )
  })

  it('translates team, goal, cycle and type', () => {
    expect(whereFor(condition({ field: 'team', value: 'team_1' }))).toEqual({
      AND: [{ teamId: { equals: 'team_1' } }],
    })
    expect(whereFor(condition({ field: 'goal', value: 'goal_1' }))).toEqual({
      AND: [{ goalId: { equals: 'goal_1' } }],
    })
    expect(whereFor(condition({ field: 'cycle', value: 'cyc_1' }))).toEqual({
      AND: [{ cycleId: { equals: 'cyc_1' } }],
    })
    expect(whereFor(condition({ field: 'type', value: 'bug' }))).toEqual({
      AND: [{ typeKey: 'bug' }],
    })
    expect(whereFor(condition({ field: 'type', value: 'wit_1' }))).toEqual({
      AND: [{ workItemTypeId: 'wit_1' }],
    })
  })

  it('translates label membership by id or name', () => {
    expect(whereFor(condition({ field: 'label', value: 'lbl_1' }))).toEqual({
      AND: [
        {
          labels: {
            some: {
              OR: [
                {
                  OR: [{ labelId: 'lbl_1' }, { label: { parentId: 'lbl_1' } }],
                },
              ],
            },
          },
        },
      ],
    })
    expect(
      whereFor(
        condition({ field: 'label', operator: 'isNoneOf', value: ['bug'] })
      )
    ).toEqual({
      AND: [
        {
          labels: {
            none: {
              OR: [
                {
                  OR: [
                    { label: { name: { equals: 'bug', mode: 'insensitive' } } },
                    {
                      label: {
                        parent: {
                          name: { equals: 'bug', mode: 'insensitive' },
                        },
                      },
                    },
                  ],
                },
              ],
            },
          },
        },
      ],
    })
    expect(
      whereFor(condition({ field: 'label', operator: 'isEmpty' }))
    ).toEqual({ AND: [{ labels: { none: {} } }] })
  })

  it('translates number and date comparisons with BigInt dates', () => {
    expect(
      whereFor(condition({ field: 'estimate', operator: 'gt', value: 3 }))
    ).toEqual({ AND: [{ estimate: { gt: 3 } }] })
    expect(
      whereFor(
        condition({ field: 'estimate', operator: 'between', value: [1, 4] })
      )
    ).toEqual({ AND: [{ estimate: { gte: 1, lte: 4 } }] })
    expect(
      whereFor(condition({ field: 'estimate', operator: 'isNot', value: 3 }))
    ).toEqual({
      AND: [
        {
          OR: [{ estimate: null }, { estimate: { not: 3 } }],
        },
      ],
    })
    expect(
      whereFor(
        condition({ field: 'dueDate', operator: 'before', value: 1700000000 })
      )
    ).toEqual({ AND: [{ dueDate: { lt: BigInt(1700000000) } }] })
    expect(
      whereFor(
        condition({
          field: 'dueDate',
          operator: 'between',
          value: [10, 20],
        })
      )
    ).toEqual({ AND: [{ dueDate: { gte: 10n, lte: 20n } }] })
    expect(
      whereFor(condition({ field: 'createdAt', operator: 'after', value: 5 }))
    ).toEqual({ AND: [{ createdAt: { gt: 5n } }] })
    expect(
      whereFor(condition({ field: 'updatedAt', operator: 'isNotEmpty' }))
    ).toEqual({ AND: [{ updatedAt: { not: null } }] })
  })

  it('translates parent presence, absence and identity', () => {
    expect(whereFor(condition({ field: 'parent', operator: 'has' }))).toEqual({
      AND: [{ parentIssueId: { not: null } }],
    })
    expect(whereFor(condition({ field: 'parent', operator: 'none' }))).toEqual({
      AND: [{ parentIssueId: null }],
    })
    expect(
      whereFor(condition({ field: 'parent', operator: 'is', value: 'iss_1' }))
    ).toEqual({ AND: [{ parentIssueId: 'iss_1' }] })
    expect(
      whereFor(
        condition({ field: 'parent', operator: 'isNot', value: 'iss_1' })
      )
    ).toEqual({
      AND: [
        {
          OR: [{ parentIssueId: null }, { parentIssueId: { not: 'iss_1' } }],
        },
      ],
    })
  })

  it('expresses blocked as the same bounded rule as summarizeLinks', () => {
    const blocked = whereFor(
      condition({ field: 'blocked', operator: 'is', value: true })
    )
    expect(firstChild(blocked)).toEqual(blockedIssueWhere('tnt_1'))
    const active = {
      tenantId: 'tnt_1',
      status: { notIn: ['done', 'canceled'] },
      workflowState: { category: { notIn: ['completed', 'canceled'] } },
    }
    const notCanceled = {
      tenantId: 'tnt_1',
      status: { not: 'canceled' },
      workflowState: { category: { not: 'canceled' } },
    }
    expect(blockedIssueWhere('tnt_1')).toEqual({
      OR: [
        {
          successorLinks: {
            some: {
              tenantId: 'tnt_1',
              OR: [
                { satisfiedWhen: 'completed', predecessor: active },
                {
                  satisfiedWhen: 'merged',
                  predecessor: { ...notCanceled, NOT: MERGED_EVIDENCE },
                },
                {
                  satisfiedWhen: 'deployed',
                  predecessor: { ...notCanceled, NOT: DEPLOYED_EVIDENCE },
                },
                {
                  satisfiedWhen: 'accepted',
                  predecessor: { ...notCanceled, NOT: ACCEPTED_EVIDENCE },
                },
              ],
            },
          },
        },
      ],
    })
    expect(
      whereFor(condition({ field: 'blocked', operator: 'is', value: false }))
    ).toEqual({ AND: [{ NOT: blockedIssueWhere('tnt_1') }] })
  })

  it('translates archived and development links', () => {
    expect(
      whereFor(condition({ field: 'archived', operator: 'is', value: true }))
    ).toEqual({ AND: [{ archivedAt: { not: null } }] })
    expect(
      whereFor(condition({ field: 'archived', operator: 'is', value: false }))
    ).toEqual({ AND: [{ archivedAt: null }] })
    expect(
      whereFor(
        condition({
          field: 'hasDevelopmentLink',
          operator: 'is',
          value: true,
        })
      )
    ).toEqual({
      AND: [{ developmentLinks: { some: { tenantId: 'tnt_1' } } }],
    })
    expect(
      whereFor(
        condition({
          field: 'agentActive',
          operator: 'is',
          value: true,
        })
      )
    ).toEqual({
      AND: [
        {
          runs: {
            some: {
              tenantId: 'tnt_1',
              status: {
                in: [
                  'proposed',
                  'planning',
                  'ready',
                  'implementing',
                  'verifying',
                  'blocked',
                ],
              },
            },
          },
        },
      ],
    })
    expect(
      whereFor(
        condition({
          field: 'needsVerification',
          operator: 'is',
          value: true,
        })
      )
    ).toEqual({
      AND: [
        {
          OR: [
            {
              acceptanceCriteria: {
                some: {
                  tenantId: 'tnt_1',
                  status: 'pending',
                },
              },
            },
            {
              runs: {
                some: {
                  tenantId: 'tnt_1',
                  status: { not: 'canceled' },
                  verifications: {
                    some: {
                      tenantId: 'tnt_1',
                      status: 'pending',
                    },
                  },
                },
              },
            },
          ],
        },
      ],
    })
  })

  it('combines nested groups with AND and OR', () => {
    const filter = createIssueFilter([
      {
        kind: 'group',
        op: 'or',
        children: [
          condition({ field: 'priority', value: 'urgent' }),
          condition({
            field: 'dueDate',
            operator: 'before',
            value: 1700000000,
          }),
        ],
      },
      condition({ field: 'status', operator: 'isNot', value: 'done' }),
    ])
    expect(issueFilterToPrismaWhere('tnt_1', filter)).toEqual({
      AND: [
        {
          OR: [
            { priority: { equals: 'urgent' } },
            { dueDate: { lt: BigInt(1700000000) } },
          ],
        },
        { NOT: { status: { in: ['done'] } } },
      ],
    })
  })

  it('treats an empty group as a no-op', () => {
    expect(issueFilterToPrismaWhere('tnt_1', createIssueFilter([]))).toEqual({})
  })
})

describe('buildWhereClause filter composition', () => {
  const filter = createIssueFilter([
    condition({ field: 'priority', operator: 'is', value: 'urgent' }),
  ])

  it('keeps tenant scope and ANDs the AST with flat filters', () => {
    const where = buildWhereClause('tnt_1', {
      tenantId: 'ignored',
      includeDeleted: false,
      filter,
      project: 'prj_1',
      priority: ['high'],
    } as Parameters<typeof buildWhereClause>[1])

    expect(where).toMatchObject({
      tenantId: 'tnt_1',
      archivedAt: null,
      projectId: 'prj_1',
      priority: { in: ['high'] },
    })
    expect(where.AND).toEqual([{ AND: [{ priority: { equals: 'urgent' } }] }])
  })

  it('lets an archived AST condition govern archive visibility', () => {
    const archivedFilter = createIssueFilter([
      condition({ field: 'archived', operator: 'is', value: true }),
    ])
    const where = buildWhereClause('tnt_1', {
      includeDeleted: false,
      filter: archivedFilter,
    } as Parameters<typeof buildWhereClause>[1])
    expect(where).not.toHaveProperty('archivedAt')
    expect(where.AND).toEqual([{ AND: [{ archivedAt: { not: null } }] }])
  })

  it('keeps the default archived scope when archived only appears inside an OR group', () => {
    const filter = createIssueFilter([
      {
        kind: 'group',
        op: 'or',
        children: [
          condition({ field: 'archived', operator: 'is', value: true }),
          condition({ field: 'priority', operator: 'is', value: 'urgent' }),
        ],
      },
    ])
    const where = buildWhereClause('tnt_1', {
      includeDeleted: false,
      filter,
    } as Parameters<typeof buildWhereClause>[1])
    expect(where.archivedAt).toBeNull()
    expect(where.AND).toEqual([
      {
        AND: [
          {
            OR: [
              { archivedAt: { not: null } },
              { priority: { equals: 'urgent' } },
            ],
          },
        ],
      },
    ])
  })

  it('keeps the default archived scope when the root combines archived with OR', () => {
    const filter = {
      v: 1 as const,
      root: {
        kind: 'group' as const,
        op: 'or' as const,
        children: [
          condition({ field: 'archived', operator: 'is', value: true }),
          condition({ field: 'priority', operator: 'is', value: 'urgent' }),
        ],
      },
    }
    const where = buildWhereClause('tnt_1', {
      includeDeleted: false,
      filter,
    } as Parameters<typeof buildWhereClause>[1])
    expect(where.archivedAt).toBeNull()
    expect(where.AND).toEqual([
      {
        OR: [{ archivedAt: { not: null } }, { priority: { equals: 'urgent' } }],
      },
    ])
  })
})
