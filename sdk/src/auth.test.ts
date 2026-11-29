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

  it.each(['bare', 'enveloped'])(
    'accepts a %s password sign-in challenge',
    async (shape) => {
      const data = {
        object: 'auth_challenge',
        challenge: {
          type: 'mfa_challenge',
          factor: { label: 'Authenticator app' },
        },
      }
      const fetch = vi
        .fn<typeof globalThis.fetch>()
        .mockResolvedValue(
          Response.json(shape === 'bare' ? data : { data, error: null })
        )
      const auth = createProjectsAuthResource({ baseUrl: '/api', fetch })

      await expect(
        auth.login({ identifier: 'test@example.com', password: 'password' })
      ).resolves.toEqual({
        data,
        error: null,
      })
    }
  )

  it.each([
    { type: 'mfa', code: '123456', path: 'mfa' },
    { type: 'email_verification', code: '123456', path: 'email-verification' },
    {
      type: 'organization_selection',
      organizationId: 'org_1',
      path: 'organization',
    },
  ] as const)(
    'continues a $type challenge through the same-origin proxy',
    async ({ path, type, ...body }) => {
      const data = {
        object: 'session',
        user: {
          object: 'user',
          id: 'user_1',
          email: 'test@example.com',
          emailVerified: true,
          firstName: 'Test',
          lastName: 'Person',
          status: 'active',
          createdAt: 1,
          updatedAt: 1,
        },
      }
      const fetch = vi
        .fn<typeof globalThis.fetch>()
        .mockResolvedValue(Response.json({ data, error: null }))
      const auth = createProjectsAuthResource({ baseUrl: '/api', fetch })
      const input = { type, ...body } as Parameters<
        typeof auth.continueChallenge
      >[0]

      await expect(auth.continueChallenge(input)).resolves.toEqual({
        data,
        error: null,
      })
      expect(fetch).toHaveBeenCalledWith(
        `/api/auth/challenges/${path}`,
        expect.objectContaining({
          body: JSON.stringify(body),
          credentials: 'include',
          method: 'POST',
        })
      )
    }
  )
})
