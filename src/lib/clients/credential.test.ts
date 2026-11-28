import { readFileSync, readdirSync } from 'node:fs'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

const createProjectsServiceCredential = vi.fn(() => ({ headersFor: vi.fn() }))
vi.mock('server-only', () => ({}))
vi.mock('@876/projects/service', () => ({ createProjectsServiceCredential }))

const src = join(process.cwd(), 'src')
function files(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const path = join(dir, entry.name)
    if (path === join(src, 'server')) return []
    return entry.isDirectory() ? files(path) : [path]
  })
}

describe('host service credential', () => {
  afterEach(() => vi.unstubAllEnvs())
  beforeEach(() => {
    vi.resetModules()
    createProjectsServiceCredential.mockClear()
    vi.stubEnv('PROJECTS_API_URL', 'https://projects.test')
  })

  it('constructs lazily', async () => {
    await import('./credential.js')
    expect(createProjectsServiceCredential).not.toHaveBeenCalled()
  })

  it('uses the local service key under the default local identity', async () => {
    vi.stubEnv('LOCAL_SERVICE_KEY', 'local-secret')
    const { getServiceCredential } = await import('./credential.js')
    getServiceCredential()
    expect(createProjectsServiceCredential).toHaveBeenCalledWith({
      secretKey: 'local-secret',
      baseUrl: 'https://projects.test',
    })
  })

  it('uses the hosted secret key when identity is 876', async () => {
    vi.stubEnv('IDENTITY_PROVIDER', '876')
    vi.stubEnv('API_876_SECRET_KEY', 'test-secret')
    const { getServiceCredential } = await import('./credential.js')
    getServiceCredential()
    expect(createProjectsServiceCredential).toHaveBeenCalledWith({
      secretKey: 'test-secret',
      baseUrl: 'https://projects.test',
    })
  })

  it('returns the same credential for repeated calls', async () => {
    const { getServiceCredential } = await import('./credential.js')
    expect(getServiceCredential()).toBe(getServiceCredential())
    expect(createProjectsServiceCredential).toHaveBeenCalledTimes(1)
  })

  it('sends the hosted secret in the auth bridge header', async () => {
    vi.stubEnv('IDENTITY_PROVIDER', '876')
    vi.stubEnv('API_876_SECRET_KEY', '876_sk_test_secret')
    let forwarded: Headers | undefined
    vi.doMock('@876/projects/shared/core/fetch/bridge', () => ({
      buildSafeBridgePath: () => '/auth/session',
      copyBridgeResponse: (response: Response) => response,
      fetchApiBridge: async (_path: string, init: { headers: Headers }) => {
        forwarded = init.headers
        return new Response('{}')
      },
    }))
    const { GET } = await import('../../app/api/auth/[...path]/route.js')
    const request = {
      method: 'GET',
      nextUrl: new URL('https://host.example/api/auth/session'),
      headers: new Headers(),
      cookies: { get: () => undefined },
      text: async () => '',
    }
    await GET(request as Parameters<typeof GET>[0], {
      params: Promise.resolve({ path: ['session'] }),
    })
    expect(forwarded?.get('X-876-API-Key')).toBe('876_sk_test_secret')
    // The Projects API sets the realm when it forwards to Core.
    expect(forwarded?.has('X-876-Realm')).toBe(false)
  })

  it('has no removed credential environment reads in web source', () => {
    const removed =
      /process\.env\.(?:API_INTERNAL_KEY|[A-Z0-9_]+_INTERNAL_KEY|[A-Z0-9_]+_SERVICE_KEY|API_876_KEY|[A-Z0-9_]+_API_876_KEY)/
    // LOCAL_SERVICE_KEY is the sanctioned local-identity key, read only in configuration.ts.
    const configuration = join(src, 'lib', 'configuration.ts')
    for (const path of files(src).filter(
      (file) => /\.[jt]sx?$/.test(file) && !file.endsWith('.test.ts')
    )) {
      const text = readFileSync(path, 'utf8')
      expect(
        path === configuration
          ? text.replaceAll('process.env.LOCAL_SERVICE_KEY', '')
          : text,
        path
      ).not.toMatch(removed)
    }
  })
})
