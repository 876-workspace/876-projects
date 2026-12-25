import { describe, expect, it } from 'vitest'

import { testResource } from './__fixtures__/resource.js'
import {
  applyViewStateToSearchParams,
  DATE_PRESETS,
  defineResourceViews,
  filterableFields,
  withResourceViewFields,
  isDynamicDateValue,
  resolveDateRange,
  type ViewCondition,
  type ViewGroup,
} from '@876/projects/views'
import {
  compileToPrismaWhere,
  compileViewQuery,
  toViewErrorResponse,
  ViewError,
  type ViewFieldMap,
} from './compile.js'

const context = { now: new Date('2026-01-01T02:00:00Z') }
const tree = (...conditions: ViewCondition[]): ViewGroup => ({
  logic: 'and',
  conditions,
})
const resource = defineResourceViews({
  ...testResource,
  scopes: { customerId: { field: 'customerId' } },
  fields: [
    ...testResource.fields,
    {
      id: 'customerId',
      label: 'Customer',
      type: 'text',
      group: 'Identity',
      filterable: true,
    },
  ],
})
const fieldMap: ViewFieldMap = {
  customerId: 'customerId',
  name: { path: 'name', nullable: true },
  age: { path: 'age', nullable: false },
  balance: { path: 'balance', nullable: true },
  tier: { path: 'tier', nullable: true },
  joined: { path: 'joinedAt', nullable: true },
  owners: 'owners',
}

describe('view contracts', () => {
  it('resolves request, stored and standard sorts before the resource default', () => {
    const defaultSort = [{ field: 'name', direction: 'asc' }] as const
    const standardSort = [{ field: 'age', direction: 'desc' }] as const
    const storedSort = [{ field: 'name', direction: 'desc' }] as const
    const requestSort = [{ field: 'age', direction: 'asc' }] as const
    const definition = defineResourceViews({
      ...testResource,
      defaultSort: [...defaultSort],
    })
    const input = { resource: definition, fieldMap, context }
    expect(compileViewQuery(input)).toEqual({
      where: {},
      orderBy: [{ name: 'asc' }, { id: 'asc' }],
      sort: defaultSort,
    })
    const standard = {
      filter: tree({ field: 'age', operator: 'not-equals', value: 10 }),
      sort: [...standardSort],
    }
    expect(compileViewQuery({ ...input, view: standard })).toEqual({
      where: { AND: [{ AND: [{ age: { not: 10 } }] }] },
      orderBy: [{ age: 'desc' }, { id: 'desc' }],
      sort: standardSort,
    })
    expect(
      compileViewQuery({ ...input, view: { filter: standard.filter } })
    ).toEqual({
      where: { AND: [{ AND: [{ age: { not: 10 } }] }] },
      orderBy: [{ name: 'asc' }, { id: 'asc' }],
      sort: defaultSort,
    })
    expect(
      compileViewQuery({
        ...input,
        view: { sort: [...storedSort] },
        standardSort: [...standardSort],
      }).orderBy
    ).toEqual([{ name: 'desc' }, { id: 'desc' }])
    expect(
      compileViewQuery({ ...input, view: {}, standardSort: [...standardSort] })
        .orderBy
    ).toEqual([{ age: 'desc' }, { id: 'desc' }])
    expect(
      compileViewQuery({
        ...input,
        view: { sort: [...storedSort] },
        standardSort: [...standardSort],
        sort: [...requestSort],
      }).orderBy
    ).toEqual([{ age: 'asc' }, { id: 'asc' }])
    expect(compileViewQuery({ ...input, sort: [] }).orderBy).toEqual([
      { id: 'asc' },
    ])
    expect(
      compileViewQuery({ ...input, resource: testResource }).orderBy
    ).toEqual([{ id: 'asc' }])
    expect(
      withResourceViewFields(definition, [
        {
          id: 'extra',
          label: 'Extra',
          type: 'text',
          group: 'Main',
          filterable: true,
        },
      ]).defaultSort
    ).toEqual(defaultSort)
  })

  it('rejects a default sort on a field outside the sortable allowlist', () => {
    expect(() =>
      defineResourceViews({
        ...testResource,
        defaultSort: [{ field: 'secret', direction: 'asc' }],
      })
    ).toThrow(/Invalid defaultSort.*Field "secret" is not sortable/)
  })
  it('keeps fixed parent scope separate from saved and ad hoc conditions', () => {
    const query = compileViewQuery({
      resource,
      fieldMap,
      context,
      scope: { customerId: 'customer_a' },
      view: {
        filter: tree({ field: 'name', operator: 'ends-with', value: 'Ltd' }),
      },
      filter: tree({ field: 'age', operator: 'not-equals', value: 10 }),
      sort: [{ field: 'age', direction: 'desc' }],
    })
    expect(query.where).toEqual({
      AND: [
        { customerId: 'customer_a' },
        { AND: [{ name: { endsWith: 'Ltd', mode: 'insensitive' } }] },
        { AND: [{ age: { not: 10 } }] },
      ],
    })
    expect(query.orderBy).toEqual([{ age: 'desc' }, { id: 'desc' }])
    expect(filterableFields(resource).map(({ id }) => id)).not.toContain(
      'customerId'
    )
  })

  it('rejects missing parent IDs and conditions on the fixed field', () => {
    expect(() => compileViewQuery({ resource, fieldMap, context })).toThrow(
      expect.objectContaining({
        code: 'views/missing-context',
        path: 'scope.customerId',
      })
    )
    expect(() =>
      compileViewQuery({
        resource,
        fieldMap,
        context,
        scope: { customerId: 'customer_a' },
        filter: tree({
          field: 'customerId',
          operator: 'is',
          value: 'customer_b',
        }),
      })
    ).toThrow(expect.objectContaining({ code: 'views/invalid-filter' }))
  })

  it('reports the first invalid path and does not supply a query', () => {
    try {
      compileViewQuery({
        resource,
        fieldMap,
        context,
        scope: { customerId: 'customer_a' },
        filter: tree({
          field: 'age',
          operator: 'not-equals',
          value: 'wrong type',
        }),
      })
      expect.unreachable('Expected a filter error')
    } catch (error) {
      expect(error).toBeInstanceOf(ViewError)
      expect(toViewErrorResponse(error as ViewError)).toMatchObject({
        status: 400,
        body: {
          error: {
            code: 'views/invalid-filter',
            param: 'filter',
            path: expect.stringContaining('conditions'),
          },
        },
      })
    }
  })

  it('rejects footer defaults', () => {
    expect(() =>
      defineResourceViews({
        ...testResource,
        systemViews: testResource.systemViews.map((view) => ({
          ...view,
          placement: 'footer',
        })),
      })
    ).toThrow(/cannot be a footer/)
  })

  it('implements nullable negative predicates without widening affirmative membership', () => {
    const where = (condition: ViewCondition) =>
      compileToPrismaWhere(tree(condition), fieldMap, { ...context, resource })
    expect(where({ field: 'name', operator: 'is-not', value: 'Test' })).toEqual(
      {
        AND: [
          {
            OR: [
              { name: null },
              { name: { not: 'Test', mode: 'insensitive' } },
            ],
          },
        ],
      }
    )
    expect(
      where({ field: 'tier', operator: 'is-any-of', value: ['gold'] })
    ).toEqual({ AND: [{ tier: { in: ['gold'] } }] })
    expect(
      where({ field: 'tier', operator: 'is-none-of', value: ['gold'] })
    ).toEqual({
      AND: [{ OR: [{ tier: null }, { tier: { notIn: ['gold'] } }] }],
    })
    expect(
      where({
        field: 'balance',
        operator: 'not-equals',
        value: '9007199254740993',
      })
    ).toEqual({
      AND: [
        { OR: [{ balance: null }, { balance: { not: 9007199254740993n } }] },
      ],
    })
    expect(where({ field: 'age', operator: 'is-empty' })).toEqual({
      AND: [{ age: { in: [] } }],
    })
    expect(where({ field: 'owners', operator: 'is-empty' })).toEqual({
      AND: [{ owners: { none: {} } }],
    })
    expect(where({ field: 'owners', operator: 'is-not-empty' })).toEqual({
      AND: [{ owners: { some: {} } }],
    })
  })

  it('checks viewer identity before running a custom relation compiler', () => {
    const condition = tree({
      field: 'owners',
      operator: 'has-any',
      value: 'current-user',
    })
    const map: ViewFieldMap = {
      owners: ({ value }) => ({ owners: { some: { id: { in: value } } } }),
    }
    expect(() =>
      compileToPrismaWhere(condition, map, { ...context, resource })
    ).toThrow(
      expect.objectContaining({
        code: 'views/missing-context',
        path: 'filter.conditions.0',
      })
    )
    expect(
      compileToPrismaWhere(condition, map, {
        ...context,
        resource,
        userId: 'user_2',
      })
    ).toEqual({
      AND: [{ owners: { some: { id: { in: ['user_2'] } } } }],
    })
  })

  it('resolves preset ranges on each side of UTC and across year end', () => {
    const west = resolveDateRange('this-year', {
      ...context,
      timeZone: 'America/Jamaica',
    })
    const east = resolveDateRange('last-quarter', {
      ...context,
      timeZone: 'Asia/Tokyo',
    })
    expect([west.start.toISOString(), west.endExclusive.toISOString()]).toEqual(
      ['2025-01-01T05:00:00.000Z', '2026-01-01T05:00:00.000Z']
    )
    expect([east.start.toISOString(), east.endExclusive.toISOString()]).toEqual(
      ['2025-09-30T15:00:00.000Z', '2025-12-31T15:00:00.000Z']
    )
    expect(
      resolveDateRange('last-week', { ...context, weekStartsOn: 0 }).startDate
    ).toBe('2025-12-21')
    expect(
      resolveDateRange('today', {
        now: new Date('2026-03-08T15:00:00Z'),
        timeZone: 'America/New_York',
      }).endExclusive.toISOString()
    ).toBe('2026-03-09T04:00:00.000Z')
    expect(DATE_PRESETS.at(-1)?.value).toBeNull()
    expect(isDynamicDateValue('last-n-days:3650')).toBe(true)
    expect(isDynamicDateValue('last-n-days:3651')).toBe(false)
  })

  it('resets every cursor on a changed view and keeps unrelated state', () => {
    const search = new URLSearchParams(
      'cursor=1&beforeCursor=2&after=3&before=4&starting_after=5&ending_before=6&q=test&view=system:all'
    )
    expect([
      ...applyViewStateToSearchParams(search, { view: 'system:all' }).keys(),
    ]).toHaveLength(8)
    expect([
      ...applyViewStateToSearchParams(search, { view: 'saved:example' }),
    ]).toEqual([
      ['q', 'test'],
      ['view', 'saved:example'],
    ])
  })
})
