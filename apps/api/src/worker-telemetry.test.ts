import { describe, expect, it, vi } from 'vitest'
import * as Sentry from '@sentry/cloudflare'
import {
  reportSlowRequest,
  routePattern,
  scrubApiEvent,
} from './worker-telemetry.js'

vi.mock('@sentry/cloudflare', () => ({
  captureMessage: vi.fn(),
  isEnabled: vi.fn(() => true),
}))

const request = new Request(
  'https://api.example/v1/organizations/org_local/issues/PROJ-1059?token=secret',
  {
    method: 'POST',
    headers: { authorization: 'Bearer secret', cookie: 'session=secret' },
    body: 'secret',
  }
)

describe('API telemetry', () => {
  it('warns once after ten seconds with only safe request metadata', () => {
    reportSlowRequest(request, 200, 10_001)
    expect(Sentry.captureMessage).toHaveBeenCalledExactlyOnceWith(
      'Slow API request',
      {
        level: 'warning',
        tags: {
          method: 'POST',
          route: '/v1/organizations/:id/issues/:id',
          status: '200',
        },
        contexts: { timing: { durationMs: 10_001 } },
      }
    )
  })

  it('skips fast and exactly ten-second requests', () => {
    reportSlowRequest(request, 200, 9999)
    reportSlowRequest(request, 200, 10_000)
    expect(Sentry.captureMessage).not.toHaveBeenCalled()
  })

  it('skips warning when Sentry is disabled', () => {
    vi.mocked(Sentry.isEnabled).mockReturnValueOnce(false)
    reportSlowRequest(request, 500, 15_000)
    expect(Sentry.captureMessage).not.toHaveBeenCalled()
  })

  it('normalizes Projects and UUID identifiers', () => {
    expect(
      routePattern(
        '/v1/projects/prj_01a29164f1ab77ed8d5b0a2c8c9d070a/issues/123e4567-e89b-12d3-a456-426614174000/42'
      )
    ).toBe('/v1/projects/:id/issues/:id/:id')
    expect(
      routePattern('/v1/files/eyJhbGciOiJIUzI1NiJ9.eyJzdWIiOiIxIn0.signature')
    ).toBe('/v1/files/:id')
    expect(routePattern('/v1/software-entity-coverage')).toBe(
      '/v1/software-entity-coverage'
    )
  })

  it('removes SDK-added request data and breadcrumbs', () => {
    const event = scrubApiEvent({
      request: {
        url: request.url,
        headers: { authorization: 'secret', cookie: 'secret' },
        data: 'secret',
        query_string: 'secret',
      },
      breadcrumbs: [{ data: { body: 'secret' } }],
    })
    expect(JSON.stringify(event)).not.toContain('secret')
  })
})
