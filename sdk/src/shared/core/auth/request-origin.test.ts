import { describe, expect, it } from 'vitest'

import { getRequestOrigin, requestUrl } from './request-origin.js'

function request(origin: string, headers: Record<string, string> = {}) {
  return { nextUrl: { origin }, headers: new Headers(headers) }
}

describe('external auth request origin', () => {
  it('uses forwarded public host and protocol, including comma-separated headers', () => {
    expect(
      getRequestOrigin(
        request('http://localhost:3010', {
          'x-forwarded-host': 'events.876.app/, internal:3010',
          'x-forwarded-proto': 'https, http',
        })
      )
    ).toBe('https://events.876.app')
  })

  it('retains localhost protocol and port', () => {
    expect(
      getRequestOrigin(
        request('http://localhost:3010', {
          host: 'localhost:3010',
          'x-forwarded-proto': 'https',
        })
      )
    ).toBe('http://localhost:3010')
  })

  it('strips internal preview ports from forwarded and fallback origins', () => {
    expect(
      getRequestOrigin(
        request('http://localhost:3010', {
          'x-forwarded-host': 'preview-3010.example.test:3010',
          'x-forwarded-proto': 'https',
        })
      )
    ).toBe('https://preview-3010.example.test')
    expect(
      getRequestOrigin(request('https://preview-3010.example.test:3010'))
    ).toBe('https://preview-3010.example.test')
  })

  it('falls back on malformed forwarded origin and builds callback URLs', () => {
    const incoming = request('https://events.876.app', {
      'x-forwarded-host': '[',
    })
    expect(getRequestOrigin(incoming)).toBe('https://events.876.app')
    expect(requestUrl(incoming, '/onboarding').href).toBe(
      'https://events.876.app/onboarding'
    )
  })
})
