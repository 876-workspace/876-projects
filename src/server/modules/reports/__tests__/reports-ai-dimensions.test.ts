import { describe, expect, it } from 'vitest'

import { buildAiUsageQuery } from '../reports.ai-repository.js'

const QUERY = { from: 1788400000, to: 1788500000, projectId: undefined } as {
  from: number
  to: number
  projectId?: string
}

describe('AI usage dimensions', () => {
  it.each([
    ['model', 'e.model_key'],
    ['canonical-model', 'e.canonical_model_key'],
    ['developer', 'e.model_developer_org_key'],
    ['provider', 'e.model_provider_key'],
    ['harness', 'e.harness_key'],
    ['controller', 'e.controller_harness_key'],
    ['route', 'e.route_key'],
    ['reasoning', 'e.reasoning_canonical'],
  ] as const)('builds a %s aggregate over %s', (dimension, column) => {
    const built = buildAiUsageQuery('tnt_1', QUERY, dimension)
    expect(built.sql).toContain(column)
  })

  it('rejects unknown dimensions', () => {
    expect(() =>
      buildAiUsageQuery('tnt_1', QUERY, 'nonsense' as never)
    ).toThrow('Unsupported AI usage dimension')
  })
})
