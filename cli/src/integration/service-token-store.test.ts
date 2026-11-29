import { mkdtemp, readFile, rm, stat } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'

import { createProjectsServiceCredential } from '@876/projects'

import {
  createFileServiceTokenStore,
  retryRejectedServiceToken,
  serviceTokenCachePath,
} from './service-token-store.js'

const BASE = 'https://projects.example.test'
let home: string
let clock: number
beforeEach(async () => {
  home = await mkdtemp(join(tmpdir(), 'svc-token-'))
  clock = 1_000_000
})
afterEach(() => rm(home, { recursive: true, force: true }))

function exchanger() {
  let n = 0
  return vi.fn(async () => {
    n += 1
    return Response.json({
      data: {
        object: 'service-token',
        accessToken: `token-${n}`,
        tokenType: 'Bearer',
        expiresIn: 300,
        expiresAt: clock + 300,
        audience: 'projects',
        scopes: [],
        organizationId: null,
      },
      error: null,
    })
  })
}

// Each call models a fresh hook process: a new credential, same disk.
function processCredential(fetch: typeof globalThis.fetch) {
  const tokenStore = createFileServiceTokenStore({
    homeDir: home,
    baseUrl: BASE,
    secretKey: 'sk_test',
    now: () => clock,
  })
  return createProjectsServiceCredential({
    secretKey: 'sk_test',
    baseUrl: BASE,
    fetch,
    tokenStore,
  })
}

const now = vi.spyOn(Date, 'now')
beforeEach(() => now.mockImplementation(() => clock * 1000))

it('reuses a persisted token across processes and stores it 0600 without the key', async () => {
  const fetch = exchanger()
  const first = await processCredential(fetch).headersFor('projects')
  const second = await processCredential(fetch).headersFor('projects')
  expect(second.data).toEqual(first.data)
  expect(fetch).toHaveBeenCalledTimes(1)
  const file = serviceTokenCachePath(home)
  expect((await stat(file)).mode & 0o777).toBe(0o600)
  expect(await readFile(file, 'utf8')).not.toContain('sk_test')
})

it('exchanges again within 60 s of expiry', async () => {
  const fetch = exchanger()
  await processCredential(fetch).headersFor('projects')
  clock += 241
  const next = await processCredential(fetch).headersFor('projects')
  expect(next.data?.['x-876-service-token']).toBe('token-2')
  expect(fetch).toHaveBeenCalledTimes(2)
})

it('keys entries by credential identity', async () => {
  const fetch = exchanger()
  await processCredential(fetch).headersFor('projects')
  const other = createProjectsServiceCredential({
    secretKey: 'sk_other',
    baseUrl: BASE,
    fetch,
    tokenStore: createFileServiceTokenStore({
      homeDir: home,
      baseUrl: BASE,
      secretKey: 'sk_other',
      now: () => clock,
    }),
  })
  await other.headersFor('projects')
  expect(fetch).toHaveBeenCalledTimes(2)
})

it('discards a token the API rejects with 401 and retries once', async () => {
  const exchange = exchanger()
  const credential = processCredential(exchange)
  const first = await credential.headersFor('projects')
  const api = vi.fn(async (_url: RequestInfo | URL, init?: RequestInit) => {
    const token = new Headers(init?.headers).get('x-876-service-token')
    return new Response(null, { status: token === 'token-1' ? 401 : 200 })
  })
  const wrapped = retryRejectedServiceToken(credential, api as typeof fetch)
  const response = await wrapped(`${BASE}/v1/x`, {
    headers: first.data ?? {},
  })
  expect(response.status).toBe(200)
  expect(api).toHaveBeenCalledTimes(2)
  expect(exchange).toHaveBeenCalledTimes(2)
  const reread = await processCredential(exchange).headersFor('projects')
  expect(reread.data?.['x-876-service-token']).toBe('token-2')
})

it('does not persist failed exchanges', async () => {
  const fail = vi.fn(async () => new Response(null, { status: 503 }))
  expect((await processCredential(fail).headersFor('projects')).error).not.toBeNull()
  const fetch = exchanger()
  await processCredential(fetch).headersFor('projects')
  expect(fetch).toHaveBeenCalledTimes(1)
})
