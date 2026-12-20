import { describe, expect, it, vi } from 'vitest'
import worker from './worker.js'

const mocks = vi.hoisted(() => ({
  fetch: vi.fn(async () => new Response('ok')),
  initialize: vi.fn(),
  captureMessage: vi.fn(),
}))

vi.mock('cloudflare:node', () => ({
  httpServerHandler: () => ({ fetch: mocks.fetch }),
}))
vi.mock('./index.js', () => ({ default: { listen: vi.fn() } }))
vi.mock('@sentry/cloudflare', () => ({
  withSentry: (options: (env: unknown) => unknown, handler: typeof worker) => ({
    fetch: (...args: Parameters<typeof handler.fetch>) => {
      mocks.initialize(options(args[1]))
      return handler.fetch(...args)
    },
  }),
  httpServerIntegration: vi.fn(),
  captureMessage: mocks.captureMessage,
  isEnabled: () => true,
}))
vi.mock('@sentry/cloudflare/request', () => ({ wrapRequestHandler: vi.fn() }))

const context = {
  waitUntil: vi.fn(),
  passThroughOnException: vi.fn(),
} as unknown as Parameters<typeof worker.fetch>[2]

describe('API worker instrumentation', () => {
  it('skips Sentry initialization and reporting without a DSN', async () => {
    const request = new Request(
      'https://api.example/health'
    ) as unknown as Parameters<typeof worker.fetch>[0]
    const result = await worker.fetch(request, {}, context)
    expect(result.status).toBe(200)
    expect(mocks.initialize).not.toHaveBeenCalled()
    expect(mocks.captureMessage).not.toHaveBeenCalled()
  })

  it('initializes through withSentry when the binding is set', async () => {
    const request = new Request(
      'https://api.example/health'
    ) as unknown as Parameters<typeof worker.fetch>[0]
    const result = await worker.fetch(
      request,
      { SENTRY_DSN: 'https://public@example.com/1' },
      context
    )
    expect(result.status).toBe(200)
    expect(mocks.initialize).toHaveBeenCalledWith(
      expect.objectContaining({
        dsn: 'https://public@example.com/1',
        sendDefaultPii: false,
      })
    )
  })
})
