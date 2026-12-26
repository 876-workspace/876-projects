import { afterEach, describe, expect, it, vi } from 'vitest'

import { buildClientQuery, sendClientRequest } from './http.js'
import { isProjectsApiUnavailable } from './api-availability.js'
import {
  projectsApiLongTimeoutMs,
  projectsApiTimeoutMs,
  projectsFetch,
} from './request-timeout.js'
import { createProjectsClient } from './client.js'
import { testCredential } from './test-credential.js'

const baseUrl = 'http://projects.test'
const path = '/v1/projects'
const never = () => new Promise<Response>(() => undefined)

afterEach(() => {
  vi.useRealTimers()
  vi.unstubAllEnvs()
  vi.restoreAllMocks()
})

describe('Projects HTTP deadline', () => {
  it('lets a slow plan import complete after the ordinary request deadline', async () => {
    vi.useFakeTimers()
    const data = {
      planId: 'pln_1',
      runId: 'run_1',
      issueId: 'iss_1',
      items: [],
      problems: [],
      documents: { created: 0, updated: 0, unchanged: 0, notUploaded: [] },
      skippedTools: 0,
    }
    const fetch = vi.fn(async () => {
      await new Promise((resolve) => setTimeout(resolve, 50_000))
      return Response.json({ data, error: null })
    })
    const client = createProjectsClient({
      baseUrl,
      fetch,
      credential: testCredential().credential,
    })
    const result = client.delivery.planImports.create('org', 'prj', {
      folder: 'plan',
      files: [{ path: 'plan.md', content: '# Plan' }],
    })
    await vi.advanceTimersByTimeAsync(50_000)
    expect(await result).toEqual({ data, error: null })
    expect(fetch).toHaveBeenCalledTimes(1)
  })

  it.each([1, 20, 100])('bounds a silent plan import of %i files by its size', async (count) => {
    vi.useFakeTimers()
    const fetch = vi.fn(never)
    const client = createProjectsClient({
      baseUrl,
      fetch,
      credential: testCredential().credential,
    })
    const result = client.delivery.planImports.create('org', 'prj', {
      folder: 'plan',
      files: Array.from({ length: count }, (_, index) => ({
        path: `file-${index}.md`,
        content: '# Plan',
      })),
    })
    const seconds = count === 1 ? 65 : count === 20 ? 160 : 300
    await vi.advanceTimersByTimeAsync(seconds * 1000)
    expect(await result).toEqual({
      data: null,
      error: {
        code: 'network/timeout',
        message: `Projects API did not answer within ${seconds} s (POST /v1/organizations/org/delivery/projects/prj/plan-imports)`,
      },
    })
    expect(fetch).toHaveBeenCalledTimes(1)
  })

  it('times out a silent mutation without retrying it', async () => {
    vi.useFakeTimers()
    const fetch = vi.fn(never)
    const result = sendClientRequest(
      { baseUrl, fetch },
      { method: 'POST', path }
    )
    await vi.advanceTimersByTimeAsync(15_000)
    const response = await result
    expect(response.networkError && response.timeout?.message).toBe(
      'Projects API did not answer within 15 s (POST /v1/projects)'
    )
    expect(fetch).toHaveBeenCalledTimes(1)
    if (response.networkError && response.timeout)
      expect(isProjectsApiUnavailable(response.timeout)).toBe(true)
  })

  it('caps retry attempts at 45 seconds', async () => {
    vi.useFakeTimers()
    const fetch = vi.fn(never)
    const result = sendClientRequest(
      { baseUrl, fetch },
      { method: 'GET', path }
    )
    await vi.advanceTimersByTimeAsync(45_000)
    const response = await result
    expect(response.networkError && response.timeout?.message).toBe(
      'Projects API did not answer within 45 s (GET /v1/projects)'
    )
    expect(fetch).toHaveBeenCalledTimes(3)
  })

  it('honors cancellation during retry delay without starting another request', async () => {
    vi.useFakeTimers()
    const controller = new AbortController()
    const fetch = vi.fn(async () => new Response(null, { status: 503 }))
    const result = sendClientRequest(
      { baseUrl, fetch },
      { method: 'GET', path, signal: controller.signal }
    )
    await vi.advanceTimersByTimeAsync(1)
    controller.abort()
    expect(await result).toEqual({
      networkError: true,
      ok: false,
      status: 0,
      payload: null,
    })
    expect(fetch).toHaveBeenCalledTimes(1)
  })

  it('covers a response body that never finishes', async () => {
    vi.useFakeTimers()
    vi.stubEnv('PROJECTS_API_TIMEOUT_MS', '100')
    const fetch = vi.fn(async () => new Response(new ReadableStream()))
    const result = sendClientRequest(
      { baseUrl, fetch },
      { method: 'GET', path, retry: false }
    )
    await vi.advanceTimersByTimeAsync(100)
    const response = await result
    expect(response.networkError && response.timeout?.code).toBe(
      'network/timeout'
    )
  })

  it('bounds a direct fetch using the same override and omits query values from the error', async () => {
    vi.useFakeTimers()
    vi.stubEnv('PROJECTS_API_TIMEOUT_MS', '100')
    const fetch = vi.fn(never)
    const result = projectsFetch(fetch)(`${baseUrl}${path}?secret=private`)
    const check = expect(result).rejects.toMatchObject({
      code: 'network/timeout',
      message: 'Projects API did not answer within 0.1 s (GET /v1/projects)',
    })
    await vi.advanceTimersByTimeAsync(100)
    await check
    expect(fetch).toHaveBeenCalledTimes(1)
  })

  it('lets the override raise, but not shorten, a long operation', () => {
    expect(projectsApiLongTimeoutMs(300_000)).toBe(300_000)
    vi.stubEnv('PROJECTS_API_TIMEOUT_MS', '100')
    expect(projectsApiLongTimeoutMs(300_000)).toBe(300_000)
    vi.stubEnv('PROJECTS_API_TIMEOUT_MS', '600000')
    expect(projectsApiLongTimeoutMs(300_000)).toBe(600_000)
  })

  it('waits for the override past the retry budget', async () => {
    vi.useFakeTimers()
    vi.stubEnv('PROJECTS_API_TIMEOUT_MS', '60000')
    const fetch = vi.fn(never)
    const result = sendClientRequest(
      { baseUrl, fetch },
      { method: 'POST', path }
    )
    await vi.advanceTimersByTimeAsync(60_000)
    const response = await result
    expect(response.networkError && response.timeout?.message).toContain(
      'within 60 s'
    )
  })

  it.each(['workflows', 'delivery'] as const)(
    'waits five minutes for run finalize through %s',
    async (resource) => {
      vi.useFakeTimers()
      const fetch = vi.fn(never)
      const client = createProjectsClient({
        baseUrl,
        credential: testCredential().credential,
        fetch,
      })
      const settled = vi.fn()
      const result = (
        resource === 'workflows'
          ? client.workflows.runFinalize('org_1', { runId: 'imprun_1' })
          : client.delivery.runs.finalize('org_1', 'imprun_1')
      ).then((value) => {
        settled()
        return value
      })
      await vi.advanceTimersByTimeAsync(299_999)
      expect(settled).not.toHaveBeenCalled()
      await vi.advanceTimersByTimeAsync(1)
      expect((await result).error?.code).toBe('network/timeout')
      expect(fetch).toHaveBeenCalledTimes(1)
    }
  )

  it('ignores invalid timeout overrides with one warning', () => {
    vi.stubEnv('PROJECTS_API_TIMEOUT_MS', '-1')
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined)
    expect(projectsApiTimeoutMs()).toBe(15_000)
    expect(projectsApiTimeoutMs()).toBe(15_000)
    expect(warn).toHaveBeenCalledTimes(1)
  })
})

describe('Projects HTTP query', () => {
  it('repeats a list as key[], and leaves out an empty one', () => {
    const query = buildClientQuery({
      expand: ['data.goal', 'data.user'],
      state: [],
      limit: 5,
    })
    expect([...new URLSearchParams(query)]).toEqual([
      ['expand[]', 'data.goal'],
      ['expand[]', 'data.user'],
      ['limit', '5'],
    ])
  })
})
