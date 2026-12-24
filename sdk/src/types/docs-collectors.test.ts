import { describe, expect, it } from 'vitest'
import { statisticsSnapshotSchema } from './docs-collectors.js'

const metric = {
  key: 'invoices-issued',
  owner: 'billing',
  category: 'sales',
  unit: 'count',
  dataScope: 'organization, platform',
  definition: 'Invoices issued in the period.',
  source: 'src/metrics/sales.ts#invoicesIssued',
  module: 'invoices',
}
const report = {
  key: 'organization-activity',
  owner: 'billing',
  category: 'sales',
  dataScope: 'platform',
  definition: 'Invoice activity by organization.',
  source: 'src/reports/activity.ts',
  columns: [
    { name: 'organization', type: 'string', description: 'Organization ID.' },
  ],
  filters: [
    { name: 'period', type: 'string', description: 'Reporting period.' },
  ],
}

describe('statistics snapshot contract', () => {
  it.each([
    'key',
    'owner',
    'category',
    'unit',
    'dataScope',
    'definition',
    'source',
  ])('requires metric %s', (field) => {
    const missing = { ...metric } as Record<string, unknown>
    delete missing[field]
    expect(
      statisticsSnapshotSchema.safeParse({ metrics: [missing], reports: [] })
        .success
    ).toBe(false)
  })
  it.each([
    'key',
    'owner',
    'category',
    'dataScope',
    'definition',
    'source',
    'columns',
    'filters',
  ])('requires report %s', (field) => {
    const missing = { ...report } as Record<string, unknown>
    delete missing[field]
    expect(
      statisticsSnapshotSchema.safeParse({ metrics: [], reports: [missing] })
        .success
    ).toBe(false)
  })
})
