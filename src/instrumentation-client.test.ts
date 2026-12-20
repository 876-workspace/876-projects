import { afterEach, describe, expect, it, vi } from 'vitest'
import * as Sentry from '@sentry/nextjs'
import { suppressProjectsHydrationDiagnostics } from './lib/hydration-diagnostics.js'

vi.mock('@sentry/nextjs', () => ({
  init: vi.fn(),
  captureRouterTransitionStart: vi.fn(),
}))
vi.mock('./lib/hydration-diagnostics.js', () => ({
  suppressProjectsHydrationDiagnostics: vi.fn(),
}))

afterEach(() => {
  vi.unstubAllEnvs()
  vi.resetModules()
})

describe('browser instrumentation', () => {
  it('skips initialization without a DSN while preserving hydration diagnostics', async () => {
    vi.stubEnv('NEXT_PUBLIC_SENTRY_DSN', '')
    await import('./instrumentation-client.js')
    expect(Sentry.init).not.toHaveBeenCalled()
    expect(suppressProjectsHydrationDiagnostics).toHaveBeenCalledOnce()
  })

  it('initializes Sentry with privacy settings and exports the router hook', async () => {
    vi.stubEnv('NEXT_PUBLIC_SENTRY_DSN', 'https://public@example.com/1')
    const instrumentation = await import('./instrumentation-client.js')
    expect(Sentry.init).toHaveBeenCalledWith(
      expect.objectContaining({
        dsn: 'https://public@example.com/1',
        sendDefaultPii: false,
        replaysSessionSampleRate: 0,
        replaysOnErrorSampleRate: 0,
        beforeSend: expect.any(Function),
      })
    )
    expect(instrumentation.onRouterTransitionStart).toBe(
      Sentry.captureRouterTransitionStart
    )
  })
})
