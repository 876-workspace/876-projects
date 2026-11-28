import express from 'express'
import request from 'supertest'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { providers, setProvidersForTest } from '../providers/index.js'
import {
  createFakeServiceAuthenticator,
  fakePrincipal,
} from '../test/fake-service-auth.js'
import { setServiceAuthenticatorForTests } from './scoped-auth.js'
import {
  requireInternalKey,
  requireOperatorReadOrInternal,
} from './internal-auth.js'
import { getSessionUserId } from './session-auth.js'

const verifySessionToken = vi.fn()
const resolveSessionAccess = vi.fn()
const SERVICE_TOKEN = 'scoped-service-token'
const READ_TOKEN = 'read-only-service-token'
const ORG = 'org_1'

function app() {
  const server = express()
  server.get(
    '/v1/organizations/:organizationId/probe',
    requireInternalKey,
    (_req, res) => {
      res.json({ userId: getSessionUserId(res) })
    }
  )
  server.get(
    '/v1/organizations/:organizationId/read-probe',
    requireOperatorReadOrInternal,
    (_req, res) => {
      res.json({ userId: getSessionUserId(res) })
    }
  )
  server.get('/v1/host/probe', requireInternalKey, (_req, res) => {
    res.json({ userId: getSessionUserId(res) })
  })
  return server
}

beforeEach(() => {
  vi.clearAllMocks()
  setServiceAuthenticatorForTests(
    createFakeServiceAuthenticator({
      [SERVICE_TOKEN]: fakePrincipal({ scopes: ['projects.platform.manage'] }),
      [READ_TOKEN]: fakePrincipal({ scopes: ['projects.platform.read'] }),
    })
  )
  setProvidersForTest({
    identity: {
      ...providers.identity,
      verifySessionToken,
      resolveSessionAccess,
    },
  })
  verifySessionToken.mockImplementation(async (token: string) =>
    token === 'good' || token === 'other-org'
      ? {
          userId: 'usr_verified',
          organizationId: token === 'good' ? ORG : 'org_2',
          realm: 'enterprise',
        }
      : null
  )
  // usr_verified is an active member of org_1 and org_2, never of org_3.
  resolveSessionAccess.mockImplementation(
    async ({ organizationId }: { organizationId: string }) =>
      ['org_1', 'org_2'].includes(organizationId)
        ? {
            status: 'ok',
            access: {
              userId: 'usr_verified',
              organizationId,
              modules: ['projects'],
              permissions: ['projects.view'],
            },
          }
        : { status: 'denied' }
  )
})

afterEach(() => {
  setServiceAuthenticatorForTests(null)
  setProvidersForTest()
})

const url = `/v1/organizations/${ORG}/probe`

describe('web user attestation over a service credential', () => {
  it('treats a verified session token as that person', async () => {
    const res = await request(app()).get(url).set({
      'x-876-service-token': SERVICE_TOKEN,
      'x-actor-session-token': 'good',
    })
    expect(res.status).toBe(200)
    expect(res.body.userId).toBe('usr_verified')
  })

  it('never makes a person from a user header alone', async () => {
    const res = await request(app()).get(url).set({
      'x-876-service-token': SERVICE_TOKEN,
      'x-actor-user-id': 'usr_forged',
    })
    expect(res.status).toBe(200)
    expect(res.body.userId).toBeNull()
  })

  it('refuses an invalid token or another organization instead of downgrading', async () => {
    const bad = await request(app()).get(url).set({
      'x-876-service-token': SERVICE_TOKEN,
      'x-actor-session-token': 'bad',
    })
    expect(bad.status).toBe(401)
  })

  it('reports a hosted provider outage as 503, not an unhandled 500', async () => {
    // A hosted provider throws its own class with the shared name.
    class HostedSessionIdentityUnavailable extends Error {
      constructor() {
        super('The identity service could not be reached.')
        this.name = 'SessionIdentityUnavailable'
      }
    }
    verifySessionToken.mockRejectedValueOnce(
      new HostedSessionIdentityUnavailable()
    )
    const res = await request(app()).get(url).set({
      'x-876-service-token': SERVICE_TOKEN,
      'x-actor-session-token': 'good',
    })
    expect(res.status).toBe(503)
    expect(res.body.error.code).toBe('projects/identity-unavailable')
  })

  it('keeps org switching working: a member of the path organization is a person there', async () => {
    // The token was minted for org_2; the path organization is org_1.
    const res = await request(app()).get(url).set({
      'x-876-service-token': SERVICE_TOKEN,
      'x-actor-session-token': 'other-org',
    })
    expect(res.status).toBe(200)
    expect(res.body.userId).toBe('usr_verified')
    expect(resolveSessionAccess).toHaveBeenCalledWith(
      expect.objectContaining({ organizationId: ORG })
    )
  })

  it('refuses a verified user without membership in the path organization', async () => {
    const res = await request(app()).get('/v1/organizations/org_3/probe').set({
      'x-876-service-token': SERVICE_TOKEN,
      'x-actor-session-token': 'good',
    })
    expect(res.status).toBe(403)
  })

  it('never attests a person on a route without a path organization', async () => {
    const res = await request(app()).get('/v1/host/probe').set({
      'x-876-service-token': SERVICE_TOKEN,
      'x-actor-session-token': 'good',
    })
    expect(res.status).toBe(200)
    expect(res.body.userId).toBeNull()
  })

  it('attests the person on the operator-read service path too', async () => {
    const res = await request(app())
      .get(`/v1/organizations/${ORG}/read-probe`)
      .set({
        'x-876-service-token': READ_TOKEN,
        'x-actor-session-token': 'good',
      })
    expect(res.status).toBe(200)
    expect(res.body.userId).toBe('usr_verified')
    const denied = await request(app())
      .get('/v1/organizations/org_3/read-probe')
      .set({
        'x-876-service-token': READ_TOKEN,
        'x-actor-session-token': 'good',
      })
    expect(denied.status).toBe(403)
  })

  it('treats a differently cased or padded agent header as an agent', async () => {
    const res = await request(app()).get(url).set({
      'x-876-service-token': SERVICE_TOKEN,
      'x-actor-session-token': 'good',
      'x-issue-actor-type': ' Agent ',
    })
    expect(res.body.userId).toBeNull()
  })

  it('never makes an agent caller a person', async () => {
    const res = await request(app()).get(url).set({
      'x-876-service-token': SERVICE_TOKEN,
      'x-actor-session-token': 'good',
      'x-issue-actor-type': 'agent',
    })
    expect(res.status).toBe(200)
    expect(res.body.userId).toBeNull()
  })

  it('ignores the token without a service credential', async () => {
    const res = await request(app())
      .get(url)
      .set({ 'x-actor-session-token': 'good' })
    expect(res.status).not.toBe(200)
  })
})
