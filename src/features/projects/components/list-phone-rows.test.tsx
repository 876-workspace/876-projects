/** @vitest-environment jsdom */

import { describe, expect, it } from 'vitest'
import type { Label } from '@876/projects/contracts'

import { CYCLE_PHONE_ROW } from './cycle-list'
import type { CycleListRow } from './cycle-list-table'
import { LABEL_PHONE_ROW } from './labels-table'

const cycle: CycleListRow = {
  id: 'c1',
  name: 'Cycle 12',
  href: '/cycles/c1',
  projectName: 'Mobile app',
  status: 'active',
  dateRange: 'Jan 1 → Jan 14',
  progressLabel: '3/8',
}

function label(extra: Partial<Label> = {}): Label {
  return {
    object: 'projects.label',
    id: 'l1',
    tenantId: 't1',
    name: 'Bug',
    color: '#e5484d',
    description: 'Something is broken',
    createdAt: 0,
    updatedAt: 0,
    ...extra,
  }
}

describe('phone rows', () => {
  it('reads a cycle as its name, then status, project, dates and progress', () => {
    expect(CYCLE_PHONE_ROW.primary(cycle)).toBe('Cycle 12')
    expect(CYCLE_PHONE_ROW.secondary(cycle)).toEqual([
      'Active',
      'Mobile app',
      'Jan 1 → Jan 14',
      '3/8',
    ])
    expect(CYCLE_PHONE_ROW.href?.(cycle)).toBe('/cycles/c1')
  })

  it('reads a label group with its count, and a grouped label as such', () => {
    const group = {
      id: 'g1',
      label: label({
        id: 'g1',
        name: 'Area',
        isGroup: true,
        description: null,
      }),
      indent: false,
      childCount: 2,
    }
    expect(LABEL_PHONE_ROW.secondary(group)).toEqual(['Group, 2 labels', null])
    const child = { id: 'l1', label: label(), indent: true, childCount: 0 }
    expect(LABEL_PHONE_ROW.secondary(child)).toEqual([
      'In a group',
      'Something is broken',
    ])
    expect(LABEL_PHONE_ROW.href?.(child)).toBe('/labels/l1')
  })
})
