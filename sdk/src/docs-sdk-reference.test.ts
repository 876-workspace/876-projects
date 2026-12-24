import { describe, expect, it } from 'vitest'

import { sdkResultDelivery } from './docs-templates'

describe('sdkResultDelivery', () => {
  it.each([
    ['Promise<Issue>', 'object'],
    [
      'Promise<{ data: Issue; error: null } | { data: null; error: ApiError }>',
      'envelope',
    ],
    [
      'Promise<{ ok: true; issue: Issue } | { ok: false; reason: string }>',
      'discriminated-result',
    ],
    ['Promise<void>', null],
    [null, null],
  ])('reads %s as %s', (returns, delivery) =>
    expect(sdkResultDelivery(returns)).toBe(delivery)
  )
})
