import { describe, expect, it } from 'vitest'

import { aiDeliveryExportHref } from './report-query.js'

describe('aiDeliveryExportHref', () => {
  it('keeps the period and the project filter', () => {
    expect(
      aiDeliveryExportHref('usage/model', {
        from: 100,
        to: 200,
        projectId: 'prj_1',
      })
    ).toBe(
      '/api/reports/ai-delivery/usage/model?from=100&to=200&projectId=prj_1'
    )
  })
})
