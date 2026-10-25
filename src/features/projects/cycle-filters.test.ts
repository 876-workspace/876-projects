import { describe, expect, it } from 'vitest'

import { parseCycleFilters } from './cycle-filters.js'

describe('parseCycleFilters', () => {
  it('defaults an absent status to Active', () => {
    const filters = parseCycleFilters({})

    expect(filters.status).toBe('active')
    expect(filters.values.status).toBe('active')
  })

  it('treats all as the explicit no-filter opt-out', () => {
    const filters = parseCycleFilters({ status: 'all' })

    expect(filters.status).toBeUndefined()
    expect(filters.values.status).toBe('all')
  })

  it.each(['upcoming', 'active', 'completed'] as const)(
    'keeps the known status %s',
    (status) => {
      const filters = parseCycleFilters({ status })

      expect(filters.status).toBe(status)
      expect(filters.values.status).toBe(status)
    }
  )

  it('falls back to Active for an unknown status', () => {
    const filters = parseCycleFilters({ status: 'archived' })

    expect(filters.status).toBe('active')
    expect(filters.values.status).toBe('active')
  })

  it('trims the status before resolving it', () => {
    expect(parseCycleFilters({ status: '  all  ' }).status).toBeUndefined()
    expect(parseCycleFilters({ status: ' active ' }).status).toBe('active')
  })

  it('reads the first value when the status param repeats', () => {
    expect(parseCycleFilters({ status: ['completed', 'active'] }).status).toBe(
      'completed'
    )
  })

  it('parses and trims the project filter', () => {
    expect(parseCycleFilters({ project: ' proj_1 ' }).project).toBe('proj_1')
    expect(parseCycleFilters({}).project).toBeUndefined()
  })
})
