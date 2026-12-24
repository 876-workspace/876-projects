import { describe, expect, it } from 'vitest'

import { buildAiUsageQuery } from '../reports.ai-repository.js'

const QUERY = { from: 1788400000, to: 1788500000, projectId: undefined } as {
  from: number
  to: number
  projectId?: string
}

describe('AI usage dimensions', () => {

  it('rejects removed duplicate dimensions and unknown dimensions', () => {
    expect(() =>
      buildAiUsageQuery('tnt_1', QUERY, 'developer' as never)
    ).toThrow('Unsupported AI usage dimension')
    expect(() =>
      buildAiUsageQuery('tnt_1', QUERY, 'provider' as never)
    ).toThrow('Unsupported AI usage dimension')
    expect(() =>
      buildAiUsageQuery('tnt_1', QUERY, 'nonsense' as never)
    ).toThrow('Unsupported AI usage dimension')
  })
})
