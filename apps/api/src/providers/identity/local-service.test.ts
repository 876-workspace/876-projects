import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { localServiceAuthenticator } from './local-service.js'
import { exchangeLocalServiceToken } from './local-service.js'
import { jwtVerify, SignJWT } from 'jose'
import {
  API_KEY_HEADER,
  SERVICE_TOKEN_HEADER,
} from '@876/projects/shared/core/service-auth/claims'
const key = 'an-explicit-local-operator-key-with-32-bytes'
beforeEach(() => {
  vi.clearAllMocks()
  vi.stubEnv('LOCAL_SERVICE_KEY', key)
})
afterEach(() => vi.unstubAllEnvs())
it('exchanges the operator key for a locally signed, organization-bound token', async () => {
  vi.stubEnv(
    'LOCAL_AUTH_SECRET',
    'a-local-signing-secret-with-at-least-32-bytes'
  )
  const result = await exchangeLocalServiceToken(key, {
    audience: 'projects',
    organizationId: 'org_local',
  })
  expect(result.status).toBe(200)
  const data = result.payload.data!
  const token = 'accessToken' in data ? data.accessToken : ''
  const verified = await jwtVerify(
    token,
    new TextEncoder().encode(process.env.LOCAL_AUTH_SECRET),
    { issuer: 'projects-local-service', audience: '876:projects' }
  )
  expect(verified.payload).toMatchObject({
    org_id: 'org_local',
    token_use: 'service',
  })
  expect(verified.payload.exp! - verified.payload.iat!).toBe(300)
  const header = (name: string) =>
    name === SERVICE_TOKEN_HEADER ? token : undefined
  expect(
    await localServiceAuthenticator.authorize(header, {
      scope: 'projects.platform.manage',
      organizationId: 'org_local',
    })
  ).toMatchObject({ ok: true })
  expect(
    await localServiceAuthenticator.authorize(header, {
      scope: 'projects.platform.manage',
      organizationId: 'org_other',
    })
  ).toEqual({ ok: false, reason: 'forbidden' })
  expect(
    await exchangeLocalServiceToken('wrong', { audience: 'projects' })
  ).toMatchObject({ status: 401, payload: { data: null } })
  expect(
    await localServiceAuthenticator.authenticate((name) =>
      name === SERVICE_TOKEN_HEADER ? `${token}tampered` : undefined
    )
  ).toBeNull()
  const expired = await new SignJWT({ token_use: 'service', org_id: null })
    .setProtectedHeader({ alg: 'HS256', typ: 'projects-local-service+jwt' })
    .setSubject('local-operator')
    .setIssuer('projects-local-service')
    .setAudience('876:projects')
    .setExpirationTime(1)
    .sign(new TextEncoder().encode(process.env.LOCAL_AUTH_SECRET))
  expect(
    await localServiceAuthenticator.authenticate((name) =>
      name === SERVICE_TOKEN_HEADER ? expired : undefined
    )
  ).toBeNull()
})
it('authorizes the local operator key without contacting Core', async () => {
  const decision = await localServiceAuthenticator.authorize(
    (name) => (name === API_KEY_HEADER ? key : undefined),
    { scope: 'projects.platform.manage', organizationId: null }
  )
  expect(decision.ok).toBe(true)
  expect(
    await localServiceAuthenticator.authorize(
      (name) => (name === API_KEY_HEADER ? key : undefined),
      { scope: 'ungranted', organizationId: null }
    )
  ).toEqual({ ok: false, reason: 'forbidden' })
})
it('rejects absent, incorrect, unconfigured and competing credentials', async () => {
  expect(
    await localServiceAuthenticator.authenticate(() => undefined)
  ).toBeNull()
  expect(
    await localServiceAuthenticator.authenticate(() => 'incorrect')
  ).toBeNull()
  expect(
    await localServiceAuthenticator.authenticate((name) =>
      name === SERVICE_TOKEN_HEADER ? 'hosted-token' : key
    )
  ).toBeNull()
  vi.stubEnv('LOCAL_SERVICE_KEY', '')
  expect(
    await localServiceAuthenticator.authenticate((name) =>
      name === API_KEY_HEADER ? key : undefined
    )
  ).toBeNull()
})
