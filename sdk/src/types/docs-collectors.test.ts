import { describe, expect, it } from 'vitest'
import {
  docsCollectorSnapshotSchema,
  statisticsSnapshotSchema,
} from './docs-collectors.js'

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
  it('accepts metrics, reports and their optional product module', () => {
    const payload = { metrics: [metric], reports: [report] }
    expect(statisticsSnapshotSchema.parse(payload)).toEqual(payload)
    expect(
      docsCollectorSnapshotSchema.parse({
        collectorKey: 'statistics',
        collectorVersion: '1',
        sourceId: 'source',
        sourcePath: 'statistics.json',
        trust: 'client-observed',
        observedRevision: null,
        fingerprint: 'fingerprint',
        collectedAt: 1,
        payload,
      }).payload
    ).toEqual(payload)
  })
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
  it('enforces collection and report bounds at the limits', () => {
    const atLimit = {
      metrics: Array.from({ length: 1000 }, () => metric),
      reports: Array.from({ length: 500 }, () => report),
    }
    expect(statisticsSnapshotSchema.safeParse(atLimit).success).toBe(true)
    expect(
      statisticsSnapshotSchema.safeParse({
        ...atLimit,
        metrics: [...atLimit.metrics, metric],
      }).success
    ).toBe(false)
    expect(
      statisticsSnapshotSchema.safeParse({
        ...atLimit,
        reports: [...atLimit.reports, report],
      }).success
    ).toBe(false)
    const columns = Array.from({ length: 100 }, () => report.columns[0])
    const filters = Array.from({ length: 50 }, () => report.filters[0])
    expect(
      statisticsSnapshotSchema.safeParse({
        metrics: [],
        reports: [{ ...report, columns, filters }],
      }).success
    ).toBe(true)
    expect(
      statisticsSnapshotSchema.safeParse({
        metrics: [],
        reports: [{ ...report, columns: [...columns, report.columns[0]] }],
      }).success
    ).toBe(false)
    expect(
      statisticsSnapshotSchema.safeParse({
        metrics: [],
        reports: [{ ...report, filters: [...filters, report.filters[0]] }],
      }).success
    ).toBe(false)
  })
})
