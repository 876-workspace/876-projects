import { describe, expect, it } from 'vitest'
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
})
