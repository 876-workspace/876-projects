import { describe, expect, it, vi } from 'vitest'
import { captureException, isEnabled } from '@sentry/core'
import { onRequestError } from './instrumentation.js'

vi.mock('@sentry/core', () => ({
  captureException: vi.fn(),
  isEnabled: vi.fn(() => true),
}))

const request = {
  path: '/projects/id?token=secret',
  method: 'GET',
  headers: { authorization: 'secret' },
}
const context = {
  routerKind: 'App Router',
  routePath: '/projects/[id]',
  routeType: 'render',
  renderSource: 'react-server-components',
  revalidateReason: undefined,
  renderType: 'dynamic',
} as const
const error = Object.assign(new Error('Load failed'), { digest: 'abc' })

describe('server request errors', () => {
  it('reports the route pattern, method and digest without raw request data', async () => {
    await onRequestError(error, request, context)
    expect(captureException).toHaveBeenCalledExactlyOnceWith(error, {
      tags: {
        route: '/projects/[id]',
        routeType: 'render',
        method: 'GET',
        digest: 'abc',
      },
    })
  })

  it('skips capture when the Worker has no enabled Sentry client', async () => {
    vi.mocked(isEnabled).mockReturnValueOnce(false)
    await onRequestError(error, request, context)
    expect(captureException).not.toHaveBeenCalled()
  })
})
