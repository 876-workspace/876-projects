import { describe, expect, it } from 'vitest'
import {
  createIssueDisplayState,
  createIssueFilter,
  encodeIssueDisplayParam,
  encodeIssueFilterParam,
} from '@876/projects/contracts'

import { parseIssueFilters } from './issue-filters.js'

describe('parseIssueFilters', () => {
  it('trims and forwards supported server filters with a bounded limit', () => {
    const result = parseIssueFilters({
      q: '  login redirect  ',
      project: '  project_1 ',
      status: 'ready-for-qa',
      priority: 'high',
      assignee: ' user_1 ',
      label: ' label_bug ',
      order: 'priority',
      group: 'assignee',
    })

    expect(result.query).toEqual({
      q: 'login redirect',
      project: 'project_1',
      assignee: 'user_1',
      label: 'label_bug',
      status: 'ready-for-qa',
      priority: 'high',
      order: 'priority',
      limit: 25,
      github: undefined,
      includeArchived: false,
      startingAfter: undefined,
    })
    expect(result.groupBy).toBe('assignee')
    expect(result.values.group).toBe('assignee')
  })

  it('accepts tenant-defined workflow-state keys instead of a fixed status enum', () => {
    const result = parseIssueFilters({ status: 'ready-for-release' })

    expect(result.query.status).toBe('ready-for-release')
    expect(result.values.status).toBe('ready-for-release')
  })

  it('drops invalid enum-like values rather than forwarding them to the service', () => {
    const result = parseIssueFilters({
      status: 'Ready For QA',
      priority: 'critical',
      order: 'newest',
      group: 'team',
    })

    expect(result.query.status).toBeUndefined()
    expect(result.query.priority).toBeUndefined()
    expect(result.query.order).toBeUndefined()
    expect(result.groupBy).toBe('none')
  })

  it('uses the caller default group when the URL does not select one', () => {
    const result = parseIssueFilters({}, 'status')

    expect(result.groupBy).toBe('status')
    expect(result.values.group).toBe('status')
  })

  it('round-trips a complex builder filter through the compact f parameter', () => {
    const filter = createIssueFilter([
      {
        kind: 'group',
        op: 'or',
        children: [
          {
            kind: 'condition',
            field: 'priority',
            operator: 'is',
            value: 'urgent',
          },
          {
            kind: 'condition',
            field: 'dueDate',
            operator: 'before',
            value: 1700000000,
          },
        ],
      },
      {
        kind: 'condition',
        field: 'status',
        operator: 'isNot',
        value: 'done',
      },
    ])
    const encoded = encodeIssueFilterParam(filter)
    const result = parseIssueFilters({ f: encoded, project: 'prj_1' })

    expect(result.filter).toEqual(filter)
    expect(result.query.filter).toEqual(filter)
    expect(result.query.project).toBe('prj_1')
    expect(result.values.f).toBe(encoded)
  })

  it('falls back safely when f is malformed instead of throwing', () => {
    const result = parseIssueFilters({ f: 'not-a-filter!', project: 'prj_1' })

    expect(result.filter).toBeUndefined()
    expect(result.query.filter).toBeUndefined()
    expect(result.query.project).toBe('prj_1')
    expect(result.values.f).toBeUndefined()
  })

  it('restores display and ordering from d when no readable params override it', () => {
    const display = createIssueDisplayState({
      properties: ['identifier', 'dueDate'],
      group: 'status',
      order: 'manual',
      showSubIssues: false,
      showEmptyGroups: true,
    })
    const result = parseIssueFilters({
      d: encodeIssueDisplayParam(display),
    })

    expect(result.display).toEqual(display)
    expect(result.groupBy).toBe('status')
    expect(result.query.order).toBe('manual')
    expect(result.values.order).toBe('manual')
  })

  it('lets readable group/order params override stored display values', () => {
    const display = createIssueDisplayState({
      group: 'status',
      order: 'manual',
    })
    const result = parseIssueFilters(
      {
        d: encodeIssueDisplayParam(display),
        group: 'project',
        order: 'created',
      },
      'priority'
    )

    expect(result.groupBy).toBe('project')
    expect(result.values.order).toBe('created')
    expect(result.display.group).toBe('project')
    expect(result.display.order).toBe('created')
    expect(result.display.properties).toEqual(display.properties)
  })

  it('falls back to defaults for a malformed display parameter', () => {
    const result = parseIssueFilters({ d: 'broken!' })

    expect(result.groupBy).toBe('none')
    expect(result.display.properties).toEqual([
      'identifier',
      'status',
      'priority',
      'assignee',
      'project',
      'updated',
    ])
  })
})
