import { describe, expect, it, vi } from 'vitest'
import { createProjectsAuthResource } from './auth.js'

describe('Projects authentication boundary', () => {
  it('forwards raw cookie responses only through the Projects origin', async () => {
    const fetch = vi.fn<typeof globalThis.fetch>().mockResolvedValue(
      new Response('ok', {
        headers: { 'set-cookie': 'session=value; HttpOnly' },
      })
    )
    const auth = createProjectsAuthResource({
      baseUrl: 'https://projects.example',
      fetch,
    })
    const response = await auth.request(['callback'], {
      method: 'POST',
      body: '{"code":"single-use"}',
    })
    expect(fetch).toHaveBeenCalledTimes(1)
    expect(fetch.mock.calls[0]?.[0]).toBe(
      'https://projects.example/auth/callback'
    )
    expect(response.headers.get('set-cookie')).toContain('session=value')
  })

  it.each([['..'], ['login/../../service-tokens'], ['https://core.example']])(
    'rejects unsafe route segments: %s',
    (segment) => {
      const fetch = vi.fn<typeof globalThis.fetch>()
      const auth = createProjectsAuthResource({
        baseUrl: 'https://projects.example',
        fetch,
      })
      expect(() => auth.request([segment])).toThrow(
        'Invalid authentication path'
      )
      expect(fetch).not.toHaveBeenCalled()
    }
  )
})
