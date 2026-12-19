import { afterEach, describe, expect, it, vi } from 'vitest'

import { sendClientRequest } from './http.js'
import { isProjectsApiUnavailable } from './api-availability.js'
import { projectsApiTimeoutMs, projectsFetch } from './request-timeout.js'

const baseUrl = 'http://projects.test'
const path = '/v1/projects'
const never = () => new Promise<Response>(() => undefined)

afterEach(() => {
  vi.useRealTimers()
  vi.unstubAllEnvs()
  vi.restoreAllMocks()
})

describe('Projects HTTP deadline', () => {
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

  it('ignores invalid timeout overrides with one warning', () => {
    vi.stubEnv('PROJECTS_API_TIMEOUT_MS', '-1')
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined)
    expect(projectsApiTimeoutMs()).toBe(15_000)
    expect(projectsApiTimeoutMs()).toBe(15_000)
    expect(warn).toHaveBeenCalledTimes(1)
  })
})
