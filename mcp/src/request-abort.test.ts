import { afterEach, describe, expect, it, vi } from 'vitest'
import { createRequestGuard } from './request-guard.js'
import { buildProjectsOperatorClient } from './server.js'
import { resetServiceCredentialForTest } from './service-credential.js'
import { config, mockProject } from './handlers.test-fixtures.js'
import {
  lastSessionActivity,
  withSessionActivity,
} from './agent-session-tools.js'

const credential = {
  async headersFor() {
    return { data: { 'x-876-service-token': 'fixture' }, error: null }
  },
}
afterEach(() => {
  resetServiceCredentialForTest()
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
  vi.useRealTimers()
})
describe('Projects MCP operator transport', () => {
  it('aborts the stuck Projects request and the same server serves follow-up tools', async () => {
    vi.useFakeTimers()
    vi.spyOn(console, 'error').mockImplementation(() => undefined)
    resetServiceCredentialForTest(credential)
    const fetch = vi.fn<typeof globalThis.fetch>()
    let stuck: AbortSignal | null | undefined
    fetch.mockImplementationOnce(async (_url, init) => {
      stuck = init?.signal
      return new Promise<Response>((_resolve, reject) => {
        stuck?.addEventListener('abort', () => reject(stuck?.reason), {
          once: true,
        })
      })
    })
    fetch.mockResolvedValueOnce(
      Response.json({
        data: mockProject,
        error: null,
      })
    )
    vi.stubGlobal('fetch', fetch)
    const client = buildProjectsOperatorClient(config)
    const guard = createRequestGuard({ timeoutMs: 1000 })
    const first = guard('projects_read', () =>
      client.projects.retrieve(config.organizationId, 'project')
    )
    await vi.advanceTimersByTimeAsync(1000)
    expect(await first).toMatchObject({ isError: true })
    expect(stuck?.aborted).toBe(true)
    expect(
      await guard('projects_read', () =>
        client.projects.retrieve(config.organizationId, 'project')
      )
    ).toMatchObject({ data: mockProject, error: null })
    expect(fetch).toHaveBeenCalledTimes(2)
  })

  it('prevents transmission of a write after credentials resolve after the tool deadline', async () => {
    vi.useFakeTimers()
    vi.spyOn(console, 'error').mockImplementation(() => undefined)
    let resolve:
      | ((value: Awaited<ReturnType<typeof credential.headersFor>>) => void)
      | undefined
    resetServiceCredentialForTest({
      headersFor: () =>
        new Promise((finish) => {
          resolve = finish
        }),
    })
    const fetch = vi.fn()
    vi.stubGlobal('fetch', fetch)
    const client = buildProjectsOperatorClient(config)
    const result = createRequestGuard({ timeoutMs: 1000 })(
      'projects_write',
      () =>
        client.issues.create(config.organizationId, {
          projectId: 'project',
          title: 'fixture issue',
        })
    )
    await vi.advanceTimersByTimeAsync(1000)
    expect(await result).toMatchObject({ isError: true })
    resolve?.(await credential.headersFor())
    await vi.advanceTimersByTimeAsync(0)
    expect(fetch).not.toHaveBeenCalled()
  })

  it('keeps a shorter SDK request timeout and updates presence only after a successful response', async () => {
    resetServiceCredentialForTest(credential)
    const fetch = vi.fn<typeof globalThis.fetch>()
    const short = new AbortController()
    fetch.mockImplementationOnce(async (_url, init) => {
      short.abort()
      expect(init?.signal?.aborted).toBe(true)
      return Response.json({ data: null, error: null }, { status: 503 })
    })
    fetch.mockResolvedValueOnce(
      Response.json({ data: mockProject, error: null })
    )
    vi.stubGlobal('fetch', fetch)
    const client = buildProjectsOperatorClient(config)
    const session = 'fixture-abort-presence'
    await withSessionActivity(session, () =>
      client.projects.retrieve(config.organizationId, 'project', {
        signal: short.signal,
      })
    )
    expect(lastSessionActivity(session)).toBeUndefined()
    await withSessionActivity(session, () =>
      client.projects.retrieve(config.organizationId, 'project')
    )
    expect(lastSessionActivity(session)).toBeGreaterThan(0)
  })
})
