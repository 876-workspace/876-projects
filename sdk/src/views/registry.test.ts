import { describe, expect, it } from 'vitest'

import { testResource } from './__fixtures__/resource.js'
import { defineResourceViewsFromTable } from './registry.js'

describe('defineResourceViewsFromTable', () => {
  const { fields, ...config } = testResource
  const row = {
    label: 'Active',
    description: 'Active people',
    section: 'Status',
    definition: {},
  }

  it('derives IDs and heading text, retaining explicitly chosen text', () => {
    const resource = defineResourceViewsFromTable(
      { ...config, defaultView: 'active' },
      fields,
      {
        active: row,
        archive: { ...row, label: 'Archive', headingLabel: 'Archived people' },
      }
    )
    expect(resource.systemViewsById.active).toMatchObject({
      id: 'active',
      headingLabel: 'Active',
    })
    expect(resource.systemViewsById.archive?.headingLabel).toBe(
      'Archived people'
    )
    expect(resource.fieldsById.name).toEqual(fields[0])
  })

  it('rejects a default that does not exist rather than falling back to All', () => {
    expect(() =>
      defineResourceViewsFromTable(
        { ...config, defaultView: 'missing' },
        fields,
        { active: row }
      )
    ).toThrow()
  })
})
