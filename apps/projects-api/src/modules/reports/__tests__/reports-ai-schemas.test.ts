import { describe, expect, it } from 'vitest'
import {
  aiDeliveryReportQuerySchema,
  aiDeliveryUsageParamsSchema,
} from '../reports.schemas.js'

describe('AI Delivery reporting contracts', () => {
  it('coerces deterministic Unix-second period and reuses project/export filters', () => {
    expect(
      aiDeliveryReportQuerySchema.parse({
        from: '100',
        to: '200',
        projectId: 'project',
        format: 'csv',
      })
    ).toEqual({ from: 100, to: 200, projectId: 'project', format: 'csv' })
  })
  it('rejects empty/reversed periods, negative time and unknown query parameters', () => {
    for (const query of [
      { from: 100, to: 100 },
      { from: 200, to: 100 },
      { from: -1, to: 200 },
      { from: 100, to: 200, tokenCost: true },
    ])
      expect(aiDeliveryReportQuerySchema.safeParse(query).success).toBe(false)
  })
  it('accepts only canonical fixed SQL grouping dimensions', () => {
    for (const dimension of ['model', 'provider', 'harness', 'route'])
      expect(
        aiDeliveryUsageParamsSchema.safeParse({
          organizationId: 'org',
          dimension,
        }).success
      ).toBe(true)
    expect(
      aiDeliveryUsageParamsSchema.safeParse({
        organizationId: 'org',
        dimension: 'model_key; DROP TABLE executions',
      }).success
    ).toBe(false)
  })
})
