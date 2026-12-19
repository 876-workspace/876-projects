import { describe, expect, it } from 'vitest'

import { routePattern, vitalsBatchSchema } from './vitals'
import { shouldSample } from './web-vitals-reporter'

describe('field vitals', () => {
  it('reports the route pattern, not the path', () => {
    expect(routePattern('/users/ada', { username: 'ada' })).toBe(
      '/users/[username]'
    )
    expect(
      routePattern('/orgs/acme/members/usr_1', { slug: 'acme', id: 'usr_1' })
    ).toBe('/orgs/[slug]/members/[id]')
    expect(routePattern('/docs/a/b', { path: ['a', 'b'] })).toBe(
      '/docs/[...path]'
    )
    expect(routePattern('/', {})).toBe('/')
  })

  it('samples every lite page view and a quarter of the rest', () => {
    expect(shouldSample('lite', 0.99)).toBe(true)
    expect(shouldSample('full', 0.1)).toBe(true)
    expect(shouldSample('full', 0.3)).toBe(false)
  })

  it('accepts only the agreed fields', () => {
    const batch = {
      route: '/users/[username]',
      sizeClass: 'compact',
      perfTier: 'full',
      connection: 'unknown',
      buildId: 'abc',
      metrics: [{ name: 'INP', value: 120, rating: 'good' }],
    }
    expect(vitalsBatchSchema.safeParse(batch).success).toBe(true)
    expect(
      vitalsBatchSchema.safeParse({ ...batch, userAgent: 'x' }).success
    ).toBe(false)
  })
})
