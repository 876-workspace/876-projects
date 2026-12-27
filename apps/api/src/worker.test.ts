import { describe, expect, it, vi } from 'vitest'
import worker from './worker.js'

const mocks = vi.hoisted(() => ({
  fetch: vi.fn(async () => new Response('ok')),
  runAiCatalogSync: vi.fn(),
  closeExpiredHandoffs: vi.fn(async () => ({ closed: 0, failed: 0 })),
  sweepFinishedRuns: vi.fn(async () => undefined),
  reconcileOpenTenants: vi.fn(async () => undefined),
  initialize: vi.fn(),
  captureMessage: vi.fn(),
  drainReminderOffsets: vi.fn(async () => ({ processed: 0, retrying: 0 })),
}))

vi.mock('./configuration/startup.js', () => ({}))
// The shared test setup resets providers through the same module.
vi.mock('./providers/index.js', () => ({
  initializeProviders: vi.fn(),
  setProvidersForTest: vi.fn(),
}))
vi.mock('./modules/calendar/calendar.service.js', () => ({
  drainReminderOffsets: mocks.drainReminderOffsets,
}))

vi.mock('cloudflare:node', () => ({
  httpServerHandler: () => ({ fetch: mocks.fetch }),
}))
vi.mock('./index.js', () => ({ default: { listen: vi.fn() } }))
vi.mock('./modules/ai-catalog/ai-catalog.sync-job.js', () => ({
  runAiCatalogSync: mocks.runAiCatalogSync,
}))
vi.mock('./modules/work-handoffs/work-handoffs.expiry.js', () => ({
  closeExpiredHandoffs: mocks.closeExpiredHandoffs,
}))
vi.mock('./modules/delivery/delivery.run-auto-close.js', () => ({
  sweepFinishedRuns: mocks.sweepFinishedRuns,
}))
vi.mock('./modules/agent-sessions/agent-session.service.js', () => ({
  reconcileOpenTenants: mocks.reconcileOpenTenants,
}))
vi.mock('@sentry/cloudflare', () => ({
  withSentry: (options: (env: unknown) => unknown, handler: typeof worker) => ({
    fetch: (...args: Parameters<typeof handler.fetch>) => {
      mocks.initialize(options(args[1]))
      return handler.fetch(...args)
    },
    scheduled: (...args: Parameters<typeof handler.scheduled>) => {
      mocks.initialize(options(args[1]))
      return handler.scheduled(...args)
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

  describe('scheduled work', () => {
    const controllerFor = (cron: string) =>
      ({ cron, scheduledTime: 0 }) as unknown as Parameters<
        typeof worker.scheduled
      >[0]
    const controller = controllerFor('0 * * * *')
    const scheduledContext = () => {
      const pending: Promise<unknown>[] = []
      return {
        pending,
        context: {
          waitUntil: (promise: Promise<unknown>) => pending.push(promise),
          passThroughOnException: vi.fn(),
        } as unknown as Parameters<typeof worker.scheduled>[2],
      }
    }

    it('syncs the catalog and checks handoffs and Runs every hour', async () => {
      mocks.reconcileOpenTenants.mockClear()
      mocks.closeExpiredHandoffs.mockClear()
      mocks.runAiCatalogSync.mockReset()
      mocks.runAiCatalogSync.mockResolvedValue({ acquired: false })
      const { pending, context } = scheduledContext()
      await worker.scheduled(controller, {}, context)
      await Promise.all(pending)
      expect(mocks.runAiCatalogSync).toHaveBeenCalledOnce()
      expect(mocks.closeExpiredHandoffs).toHaveBeenCalledOnce()
      expect(mocks.sweepFinishedRuns).toHaveBeenCalledOnce()
      expect(mocks.reconcileOpenTenants).not.toHaveBeenCalled()
    })

    it('runs only the agent session reconcile every minute', async () => {
      mocks.reconcileOpenTenants.mockClear()
      mocks.closeExpiredHandoffs.mockClear()
      mocks.runAiCatalogSync.mockReset()
      const { pending, context } = scheduledContext()
      await worker.scheduled(controllerFor('* * * * *'), {}, context)
      await Promise.all(pending)
      expect(pending).toHaveLength(2)
      expect(mocks.reconcileOpenTenants).toHaveBeenCalledOnce()
      expect(mocks.drainReminderOffsets).toHaveBeenCalledWith(25)
      expect(mocks.runAiCatalogSync).not.toHaveBeenCalled()
      expect(mocks.closeExpiredHandoffs).not.toHaveBeenCalled()
    })

    it('fails on a cron trigger that has no job', async () => {
      const { pending, context } = scheduledContext()
      await expect(
        worker.scheduled(controllerFor('5 * * * *'), {}, context)
      ).rejects.toThrow('No scheduled job for the cron "5 * * * *"')
      expect(pending).toEqual([])
    })

    it('fails the run when every source failed', async () => {
      mocks.runAiCatalogSync.mockReset()
      mocks.runAiCatalogSync.mockResolvedValue({
        acquired: true,
        value: { runs: [{ status: 'failed' }, { status: 'failed' }] },
      })
      const { pending, context } = scheduledContext()
      await worker.scheduled(controller, {}, context)
      await expect(Promise.all(pending)).rejects.toThrow(
        'AI catalog sync failed for every source'
      )
    })

    it('closes expired handoffs, also when the catalog sync fails', async () => {
      mocks.closeExpiredHandoffs.mockClear()
      mocks.sweepFinishedRuns.mockClear()
      mocks.runAiCatalogSync.mockReset()
      mocks.runAiCatalogSync.mockRejectedValue(new Error('down'))
      const { pending, context } = scheduledContext()
      await worker.scheduled(controller, {}, context)
      const outcomes = await Promise.allSettled(pending)
      expect(outcomes.map(({ status }) => status)).toEqual([
        'rejected',
        'fulfilled',
        'fulfilled',
      ])
      expect(mocks.closeExpiredHandoffs).toHaveBeenCalledOnce()
      expect(mocks.sweepFinishedRuns).toHaveBeenCalledOnce()
    })

    it('syncs the catalog when closing handoffs fails', async () => {
      mocks.closeExpiredHandoffs.mockRejectedValueOnce(new Error('down'))
      mocks.runAiCatalogSync.mockReset()
      mocks.runAiCatalogSync.mockResolvedValue({ acquired: false })
      const { pending, context } = scheduledContext()
      await worker.scheduled(controller, {}, context)
      const outcomes = await Promise.allSettled(pending)
      expect(outcomes.map(({ status }) => status)).toEqual([
        'fulfilled',
        'rejected',
        'fulfilled',
      ])
      expect(mocks.runAiCatalogSync).toHaveBeenCalledOnce()
    })

    it('syncs the catalog and closes handoffs when the Run sweep fails', async () => {
      mocks.closeExpiredHandoffs.mockClear()
      mocks.sweepFinishedRuns.mockRejectedValueOnce(new Error('down'))
      mocks.runAiCatalogSync.mockReset()
      mocks.runAiCatalogSync.mockResolvedValue({ acquired: false })
      const { pending, context } = scheduledContext()
      await worker.scheduled(controller, {}, context)
      const outcomes = await Promise.allSettled(pending)
      expect(outcomes.map(({ status }) => status)).toEqual([
        'fulfilled',
        'fulfilled',
        'rejected',
      ])
      expect(mocks.runAiCatalogSync).toHaveBeenCalledOnce()
      expect(mocks.closeExpiredHandoffs).toHaveBeenCalledOnce()
    })
  })
})
