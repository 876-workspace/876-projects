import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { localServiceAuthenticator } from './local-service.js'
import { API_KEY_HEADER, SERVICE_TOKEN_HEADER } from '@876/core/service-auth/claims'
const key = 'an-explicit-local-operator-key-with-32-bytes'
beforeEach(() => { vi.clearAllMocks(); vi.stubEnv('LOCAL_SERVICE_KEY', key) })
afterEach(() => vi.unstubAllEnvs())
it('authorizes the local operator key without contacting Core', async () => {
  const decision = await localServiceAuthenticator.authorize((name) => name === API_KEY_HEADER ? key : undefined,
    { scope: 'projects.platform.manage', organizationId: null })
  expect(decision.ok).toBe(true)
  expect(await localServiceAuthenticator.authorize((name) => name === API_KEY_HEADER ? key : undefined,
    { scope: 'ungranted', organizationId: null })).toEqual({ ok: false, reason: 'forbidden' })
})
it('rejects absent, incorrect, unconfigured and competing credentials', async () => {
  expect(await localServiceAuthenticator.authenticate(() => undefined)).toBeNull()
  expect(await localServiceAuthenticator.authenticate(() => 'incorrect')).toBeNull()
  expect(await localServiceAuthenticator.authenticate((name) => name === SERVICE_TOKEN_HEADER ? 'hosted-token' : key)).toBeNull()
  vi.stubEnv('LOCAL_SERVICE_KEY', '')
  expect(await localServiceAuthenticator.authenticate((name) => name === API_KEY_HEADER ? key : undefined)).toBeNull()
})
