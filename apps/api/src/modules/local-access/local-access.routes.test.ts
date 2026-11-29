import express from 'express'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { errorHandler } from '../../http/error-handler.js'
import { setProvidersForTest } from '../../providers/index.js'
import { providerSelections } from '../../configuration/providers.js'
import {
  createLocalAuthRouter,
  createLocalStorageRouter,
} from './local-access.routes.js'

const { loginLocal, verifyLocalSession } = vi.hoisted(() => ({
  loginLocal: vi.fn(),
  verifyLocalSession: vi.fn(),
}))

vi.mock('../../providers/identity/local-auth.js', () => ({
  loginLocal,
  verifyLocalSession,
}))

const repository = vi.hoisted(() => ({
  revokeSession: vi.fn(),
  user: vi.fn(),
  organization: vi.fn(),
  membership: vi.fn(),
}))

vi.mock('../../providers/identity/local.repository.js', () => ({
  localIdentityRepository: repository,
}))

import supertest from 'supertest'

function app() {
  const server = express()
  server.use(express.json())
  server.use(createLocalAuthRouter())
  server.use(errorHandler)
  return server
}

const TOKEN = 'local-session-token'

beforeEach(() => {
  vi.clearAllMocks()
  setProvidersForTest()
  // The router gates on the selected identity provider.
  vi.stubEnv('IDENTITY_PROVIDER', 'local')
  providerSelections()
})

afterEach(() => {
  setProvidersForTest()
  vi.unstubAllEnvs()
})

describe('local storage routes', () => {
  it.each([undefined, 'https://projects.example.test/'])(
    'allows browser uploads from the installation web origin (%s)',
    async (publicUrl) => {
      const origin = publicUrl?.replace(/\/$/, '') ?? 'http://localhost:3008'
      vi.stubEnv('PROJECTS_PUBLIC_URL', publicUrl)
      vi.stubEnv('PROJECTS_WEB_URL', undefined)
      vi.stubEnv('NEXT_PUBLIC_PROJECTS_URL', undefined)
      const server = express()
      server.use(createLocalStorageRouter())
      const response = await supertest(server)
        .options('/local/storage/file/upload')
        .set('Origin', origin)
        .set('Access-Control-Request-Method', 'PUT')
      expect(response.status).toBe(204)
      expect(response.headers['access-control-allow-origin']).toBe(origin)
    }
  )
})

describe('local authentication routes', () => {
  it('bounds password attempts for one client', async () => {
    loginLocal.mockResolvedValue(null)
    const server = app()
    for (let index = 0; index < 30; index++) {
      const response = await supertest(server).post('/local/auth/login').send({
        email: 'owner@example.com',
        password: 'wrong',
        organizationId: 'org_local',
      })
      expect(response.status).toBe(401)
    }
    const limited = await supertest(server).post('/local/auth/login').send({
      email: 'owner@example.com',
      password: 'wrong',
      organizationId: 'org_local',
    })
    expect(limited.status).toBe(429)
    expect(limited.body.error.code).toBe('projects/login-rate-limited')
    expect(loginLocal).toHaveBeenCalledTimes(30)
  })
  it('logs in with verified local credentials and returns a session token', async () => {
    loginLocal.mockResolvedValue({ token: TOKEN, expiresAt: 123 })
    const response = await supertest(app()).post('/local/auth/login').send({
      email: 'owner@example.com',
      password: 'correct-horse-battery',
      organizationId: 'org_local',
    })
    expect(response.status).toBe(200)
    expect(response.body).toEqual({
      data: { token: TOKEN, expiresAt: 123 },
      error: null,
    })
    expect(response.headers['cache-control']).toContain('no-store')
  })

  it('denies wrong local credentials without exposing account state', async () => {
    loginLocal.mockResolvedValue(null)
    const response = await supertest(app()).post('/local/auth/login').send({
      email: 'owner@example.com',
      password: 'wrong-password-value',
      organizationId: 'org_local',
    })
    expect(response.status).toBe(401)
    expect(response.body.error.code).toBe('projects/unauthorized')
  })

  it('rejects malformed login input', async () => {
    const response = await supertest(app())
      .post('/local/auth/login')
      .send({ email: 'not-an-email', password: 'x', organizationId: '' })
    expect(response.status).toBe(400)
    expect(loginLocal).not.toHaveBeenCalled()
  })

  it('revokes the presented session on logout', async () => {
    verifyLocalSession.mockResolvedValue({
      userId: 'user_owner',
      organizationId: 'org_local',
      sessionId: 'ses_1',
    })
    repository.revokeSession.mockResolvedValue({})
    const response = await supertest(app())
      .post('/local/auth/logout')
      .set('authorization', `Bearer ${TOKEN}`)
    expect(response.status).toBe(200)
    expect(response.body).toEqual({ data: { revoked: true }, error: null })
    expect(repository.revokeSession).toHaveBeenCalledExactlyOnceWith('ses_1')
  })

  it('rejects logout for an unknown or revoked session', async () => {
    verifyLocalSession.mockResolvedValue(null)
    const response = await supertest(app())
      .post('/local/auth/logout')
      .set('authorization', `Bearer ${TOKEN}`)
    expect(response.status).toBe(401)
    expect(repository.revokeSession).not.toHaveBeenCalled()
  })

  it('returns the verified session profile for a live token', async () => {
    verifyLocalSession.mockResolvedValue({
      userId: 'user_owner',
      organizationId: 'org_local',
      sessionId: 'ses_1',
    })
    repository.user.mockResolvedValue({
      id: 'user_owner',
      email: 'owner@example.com',
      name: 'Owner',
    })
    repository.organization.mockResolvedValue({
      id: 'org_local',
      name: 'Local Org',
      slug: 'local-org',
    })
    repository.membership.mockResolvedValue({
      id: 'mem_1',
      role: 'admin',
    })
    const response = await supertest(app())
      .get('/local/auth/session')
      .set('authorization', `Bearer ${TOKEN}`)
    expect(response.status).toBe(200)
    expect(response.body.data).toMatchObject({
      user: {
        id: 'user_owner',
        email: 'owner@example.com',
        firstName: 'Owner',
        lastName: null,
        avatar: null,
      },
      organization: {
        id: 'org_local',
        name: 'Local Org',
        slug: 'local-org',
        role: 'admin',
      },
    })
  })

  it('reports missing profile rows as unauthorized', async () => {
    verifyLocalSession.mockResolvedValue({
      userId: 'user_owner',
      organizationId: 'org_local',
      sessionId: 'ses_1',
    })
    repository.user.mockResolvedValue(null)
    const response = await supertest(app())
      .get('/local/auth/session')
      .set('authorization', `Bearer ${TOKEN}`)
    expect(response.status).toBe(401)
  })
})
