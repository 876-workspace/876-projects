import { afterEach, describe, expect, it, vi } from 'vitest'

const create876PlatformClient = vi.fn(() => ({}))
vi.mock('../core/platform/index.js', async (importOriginal) => ({
  ...(await importOriginal<Record<string, unknown>>()),
  create876PlatformClient,
}))

describe('identity876.createHostPlatformClient', () => {
  afterEach(() => {
    vi.unstubAllEnvs()
    create876PlatformClient.mockClear()
  })

  it('targets Core at API_URL', async () => {
    vi.stubEnv('API_URL', 'https://core.example.test')
    const { identity876 } = await import('../identity/876.js')
    identity876.createHostPlatformClient('req_1')
    expect(create876PlatformClient).toHaveBeenCalledWith(
      expect.objectContaining({ baseUrl: 'https://core.example.test' })
    )
  })
})
