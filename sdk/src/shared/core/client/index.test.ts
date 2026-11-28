import { afterEach, describe, expect, it, vi } from 'vitest'
import { resolve876ApiBaseUrl } from './index.js'

describe('resolve876ApiBaseUrl', () => {
  afterEach(() => vi.unstubAllEnvs())

  it('uses the configured Core API URL', () => {
    vi.stubEnv('NEXT_PUBLIC_876_API_URL', 'https://core.example.test')

    expect(resolve876ApiBaseUrl(undefined, ['NEXT_PUBLIC_876_API_URL'])).toBe(
      'https://core.example.test'
    )
  })

  it('uses the local Core URL in production without configuration', () => {
    vi.stubEnv('NODE_ENV', 'production')
    vi.stubEnv('NEXT_PUBLIC_876_API_URL', undefined)

    expect(resolve876ApiBaseUrl(undefined, ['NEXT_PUBLIC_876_API_URL'])).toBe(
      'http://localhost:4000'
    )
  })
})
