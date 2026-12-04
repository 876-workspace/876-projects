import { describe, expect, it } from 'vitest'

import { defineMetric } from './definition.js'
import { flow } from './definition.test.js'
import { createMetricRegistry } from './registry.js'

const first = defineMetric(flow)
const second = defineMetric({ ...flow, key: 'invoiced' })
const options = { categories: [{ key: 'sales', label: 'Sales' }] }

describe('createMetricRegistry', () => {
  it('lists, gets and checks metrics', () => {
    const registry = createMetricRegistry('billing', [first, second], options)
    expect(registry.owner).toBe('billing')
    expect(registry.list()).toEqual([first, second])
    expect(registry.get('invoiced')).toBe(second)
    expect(registry.get('missing')).toBeUndefined()
    expect(registry.has('net-sales')).toBe(true)
    expect(registry.has('missing')).toBe(false)
  })
  it('rejects duplicate keys', () =>
    expect(() =>
      createMetricRegistry('billing', [first, first], options)
    ).toThrow(/Duplicate/))
  it('rejects a different owner', () =>
    expect(() => createMetricRegistry('platform', [first], options)).toThrow(
      /owned by/
    ))

  it('rejects an unknown category', () => {
    expect(() =>
      createMetricRegistry('billing', [first], { categories: [] })
    ).toThrow('Metric "net-sales" has unknown category "sales".')
  })

  it('rejects duplicate category keys', () => {
    expect(() =>
      createMetricRegistry('billing', [first], {
        categories: [...options.categories, { key: 'sales', label: 'Other' }],
      })
    ).toThrow('Duplicate statistic category key "sales".')
  })

  it('returns categories in their declared order', () => {
    const categories = [
      { key: 'payments', label: 'Payments' },
      ...options.categories,
    ]
    const registry = createMetricRegistry('billing', [first], { categories })
    expect(registry.categories()).toEqual(categories)
    registry.categories().reverse()
    expect(registry.categories()).toEqual(categories)
  })

  it('filters definitions by scope', () => {
    const project = defineMetric({
      ...flow,
      key: 'project-count',
      unit: 'count',
      currencyMode: 'none',
      scopes: ['project'],
    })
    const both = defineMetric({
      ...project,
      key: 'shared-count',
      scopes: ['organization', 'project'],
    })
    const registry = createMetricRegistry(
      'billing',
      [first, project, both],
      options
    )
    expect(registry.forScope('organization')).toEqual([first, both])
    expect(registry.forScope('project')).toEqual([project, both])
  })
})
