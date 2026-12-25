import { describe, expect, it } from 'vitest'

import { testCustomerViews as customerViews } from './test-fixtures'

import {
  buildDataTableGroups,
  describeCondition,
  describeFilterTree,
  formatConditionValue,
  formatRelativeDateLabel,
  formatRelativeUpdated,
  formatSortSummary,
  moneyMajorToMinor,
  moneyMinorToMajor,
  normalizeDefinitionForCompare,
  pruneFilterGroup,
} from './filter-utils'

describe('filter-utils', () => {
  it('converts money major and minor units accurately', () => {
    expect(moneyMajorToMinor('100')).toBe(10000)
    expect(moneyMajorToMinor('1,234.56')).toBe(123456)
    expect(moneyMajorToMinor('')).toBeNull()
    expect(moneyMajorToMinor('abc')).toBeNull()

    expect(moneyMinorToMajor(10000)).toBe('100')
    expect(moneyMinorToMajor(123456)).toBe('1234.56')
    expect(moneyMinorToMajor('5050')).toBe('50.50')
  })

  it('formats relative date labels and timestamps', () => {
    expect(formatRelativeDateLabel('today')).toBe('today')
    expect(formatRelativeDateLabel('this-week')).toBe('this week')
    expect(formatRelativeDateLabel('this-month')).toBe('this month')
    expect(formatRelativeDateLabel('last-n-days:30')).toBe('last 30 days')

    const now = 1_700_000_000_000
    expect(formatRelativeUpdated(now - 5_000, now)).toBe(
      'Updated a few seconds ago'
    )
    expect(formatRelativeUpdated(now - 65_000, now)).toBe(
      'Updated a minute ago'
    )
    expect(formatRelativeUpdated(now - 300_000, now)).toBe(
      'Updated 5 minutes ago'
    )
  })

  it('renders plain-language filter previews including nested AND/OR groups', () => {
    const summary = describeFilterTree(
      {
        logic: 'and',
        conditions: [
          { field: 'status', operator: 'is-any-of', value: ['active'] },
          {
            logic: 'or',
            conditions: [
              {
                field: 'outstandingReceivable',
                operator: 'greater-than',
                value: 100000,
              },
              { field: 'kind', operator: 'is-any-of', value: ['business'] },
            ],
          },
        ],
      },
      customerViews.fieldsById,
      (minor) => `$${moneyMinorToMajor(minor)}`
    )

    expect(summary).toBe(
      'Status is Active and (Receivables is greater than $1000 or Type is Business)'
    )

    expect(
      describeCondition(
        { field: 'createdAt', operator: 'relative', value: 'last-n-days:30' },
        customerViews.fieldsById
      )
    ).toBe('Created is in last 30 days')

    expect(
      formatConditionValue(
        {
          field: 'outstandingReceivable',
          operator: 'between',
          value: [5000, 10000],
        },
        customerViews.fieldsById.outstandingReceivable,
        (minor) => `$${moneyMinorToMajor(minor)}`
      )
    ).toBe('$50 – $100')
  })

  it('prunes empty nested groups and normalizes definitions for dirty comparison', () => {
    expect(
      pruneFilterGroup({
        logic: 'and',
        conditions: [{ logic: 'or', conditions: [] }],
      })
    ).toBeUndefined()

    const a = normalizeDefinitionForCompare(
      { sort: [{ field: 'name', direction: 'asc' }] },
      ['name', 'email']
    )
    const b = normalizeDefinitionForCompare(
      {
        sort: [{ field: 'name', direction: 'asc' }],
        columns: ['name', 'email'],
        display: { density: 'comfortable', groupBy: null, wrapText: false },
      },
      ['name', 'email']
    )
    expect(a).toBe(b)
  })

  it('formats sort summaries and builds table groups with server counts', () => {
    expect(
      formatSortSummary(
        [
          { field: 'name', direction: 'asc' },
          { field: 'outstandingReceivable', direction: 'desc' },
        ],
        customerViews.fieldsById
      )
    ).toBe('Sorted by Customer, Receivables (descending)')

    const rows = [
      { id: '1', kind: 'business' },
      { id: '2', kind: 'business' },
      { id: '3', kind: 'individual' },
    ]
    const groups = buildDataTableGroups({
      rows,
      field: customerViews.fieldsById.kind!,
      groupCounts: [
        { value: 'business', count: 14 },
        { value: 'individual', count: 8 },
      ],
      getValue: (row) => row.kind,
    })

    expect(groups).toEqual([
      {
        key: 'business',
        fieldLabel: 'Type',
        valueLabel: 'Business',
        count: 14,
        icon: undefined,
        rows: [rows[0], rows[1]],
      },
      {
        key: 'individual',
        fieldLabel: 'Type',
        valueLabel: 'Individual',
        count: 8,
        icon: undefined,
        rows: [rows[2]],
      },
    ])
  })

  it('uses category names for matching relation options and IDs for unknown categories', () => {
    const groups = buildDataTableGroups({
      rows: [{ categoryId: 'cat_consulting' }, { categoryId: 'cat_archived' }],
      field: {
        id: 'category',
        label: 'Category',
        type: 'relation',
        filterable: true,
        groupable: true,
        group: 'Item',
        options: [{ value: 'cat_consulting', label: 'Consulting' }],
      },
      groupCounts: [],
      getValue: (row) => row.categoryId,
    })

    expect(groups.map(({ key, valueLabel }) => ({ key, valueLabel }))).toEqual([
      { key: 'cat_consulting', valueLabel: 'Consulting' },
      { key: 'cat_archived', valueLabel: 'cat_archived' },
    ])
  })
})
