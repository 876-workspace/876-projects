import { describe, expect, it } from 'vitest'
import { setScrubbedRoutePattern } from '@/components/ui/analytics/route-scrub'
import { scrubSentryEvent } from './sentry-scrubber.js'

describe('scrubSentryEvent', () => {
  it('removes request credentials, bodies and query strings', () => {
    const event = scrubSentryEvent({
      request: {
        method: 'POST',
        url: 'https://projects.example/issues?token=secret#fragment',
        query_string: 'token=secret',
        headers: { authorization: 'Bearer secret', cookie: 'session=secret' },
        cookies: { session: 'secret' },
        data: { password: 'secret' },
      },
      breadcrumbs: [{ data: { url: '/issues?token=secret' } }],
    })
    expect(event.request).toEqual({
      method: 'POST',
      url: 'https://projects.example/issues',
    })
    expect(JSON.stringify(event)).not.toContain('secret')
  })

  it('sends no record id while a not-found page is showing', () => {
    setScrubbedRoutePattern('/issues/[issueRef]')
    try {
      const event = scrubSentryEvent({
        request: { url: 'https://projects.example/issues/ENG-404' },
        transaction: '/issues/ENG-404',
      })
      expect(JSON.stringify(event)).not.toContain('ENG-404')
    } finally {
      setScrubbedRoutePattern(null)
    }
  })
})
