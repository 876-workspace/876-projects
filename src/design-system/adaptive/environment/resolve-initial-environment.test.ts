import { beforeEach, describe, expect, it, vi } from 'vitest'

const request = vi.hoisted(() => ({
  cookies: new Map<string, string>(),
  headers: new Map<string, string>(),
}))

vi.mock('next/headers', () => ({
  cookies: async () => ({
    get: (name: string) => {
      const value = request.cookies.get(name)
      return value === undefined ? undefined : { name, value }
    },
  }),
  headers: async () => ({
    get: (name: string) => request.headers.get(name) ?? null,
  }),
}))

import { resolveInitialEnvironment } from './resolve-initial-environment'

const IPHONE =
  'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Mobile/15E148 Safari/604.1'
const DESKTOP =
  'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/151.0.0.0 Safari/537.36'
const IPAD =
  'Mozilla/5.0 (iPad; CPU OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Safari/604.1'

describe('resolveInitialEnvironment', () => {
  beforeEach(() => {
    request.cookies.clear()
    request.headers.clear()
  })

  it('uses the saved size class first', async () => {
    request.cookies.set('876_env_size', 'medium')
    request.headers.set('user-agent', IPHONE)
    expect(await resolveInitialEnvironment()).toEqual({
      size: 'medium',
      input: 'touch',
    })
  })

  it('ignores a cookie that is not a size class', async () => {
    request.cookies.set('876_env_size', 'huge')
    request.headers.set('user-agent', DESKTOP)
    expect((await resolveInitialEnvironment()).size).toBe('expanded')
  })

  it('treats the mobile client hint as a phone', async () => {
    request.headers.set('sec-ch-ua-mobile', '?1')
    request.headers.set('user-agent', DESKTOP)
    expect(await resolveInitialEnvironment()).toEqual({
      size: 'compact',
      input: 'touch',
    })
  })

  it('treats an iPhone user agent as a phone', async () => {
    request.headers.set('user-agent', IPHONE)
    expect(await resolveInitialEnvironment()).toEqual({
      size: 'compact',
      input: 'touch',
    })
  })

  it('treats a desktop user agent as expanded with a pointer', async () => {
    request.headers.set('user-agent', DESKTOP)
    expect(await resolveInitialEnvironment()).toEqual({
      size: 'expanded',
      input: 'pointer',
    })
  })

  it('gives a tablet touch input without the phone size', async () => {
    request.headers.set('user-agent', IPAD)
    expect(await resolveInitialEnvironment()).toEqual({
      size: 'expanded',
      input: 'touch',
    })
  })
})
