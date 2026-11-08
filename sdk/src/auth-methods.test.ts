import { describe, expect, it } from 'vitest'
import { fetchAuthMethods } from './auth.js'

const respond = (body: unknown, status = 200) =>
  (async () => Response.json(body, { status })) as unknown as typeof fetch

describe('fetchAuthMethods', () => {
  it('returns known methods and ignores additive kinds', async () => {
    const methods = await fetchAuthMethods({
      baseUrl: 'http://api.test',
      fetch: respond({
        data: {
          methods: [
            { kind: 'password' },
            { kind: 'oidc', label: 'SSO' },
            { kind: 'passkey' },
          ],
        },
        error: null,
      }),
    })
    expect(methods).toEqual([
      { kind: 'password' },
      { kind: 'oidc', label: 'SSO' },
    ])
  })

  it('fails on an error or malformed response', async () => {
    await expect(
      fetchAuthMethods({ baseUrl: 'http://api.test', fetch: respond({}, 500) })
    ).rejects.toThrow('unavailable')
    await expect(
      fetchAuthMethods({
        baseUrl: 'http://api.test',
        fetch: respond({ data: {} }),
      })
    ).rejects.toThrow('invalid')
  })
})
