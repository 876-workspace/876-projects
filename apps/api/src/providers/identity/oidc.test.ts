import { createServer, type Server } from 'node:http'
import type { AddressInfo } from 'node:net'
import { SignJWT, exportJWK, generateKeyPair, type JWK } from 'jose'
import {
  afterAll,
  beforeAll,
  beforeEach,
  describe,
  expect,
  it,
  vi,
} from 'vitest'

type User = {
  id: string
  email: string
  name: string
  passwordHash: string
  active: boolean
}
type Membership = {
  id: string
  organizationId: string
  userId: string
  role: string
  active: boolean
  permissions: string[]
}
const store = vi.hoisted(() => ({
  users: [] as User[],
  links: [] as { issuer: string; subject: string; userId: string }[],
  memberships: [] as Membership[],
  organizations: [] as { id: string; active: boolean }[],
  sessions: [] as { id: string; userId: string; organizationId: string }[],
}))

vi.mock('./local.repository.js', () => {
  const org = (id: string) => store.organizations.find((o) => o.id === id)
  const user = (id: string) => store.users.find((u) => u.id === id)
  const withRefs = (m: Membership) => ({
    ...m,
    user: user(m.userId)!,
    organization: org(m.organizationId)!,
  })
  return {
    localIdentityRepository: {
      userByExternalIdentity: async (issuer: string, subject: string) => {
        const link = store.links.find(
          (l) => l.issuer === issuer && l.subject === subject
        )
        return link ? (user(link.userId) ?? null) : null
      },
      linkExternalIdentity: async (data: {
        issuer: string
        subject: string
        userId: string
      }) => void store.links.push(data),
      createUser: async (data: Omit<User, 'active'>) => {
        const created = { ...data, active: true }
        store.users.push(created)
        return created
      },
      userByEmail: async (email: string) =>
        store.users.find((u) => u.email === email) ?? null,
      organization: async (id: string) => org(id) ?? null,
      routingMemberships: async (userId: string) =>
        store.memberships.filter((m) => m.userId === userId).map(withRefs),
      membership: async (organizationId: string, userId: string) => {
        const row = store.memberships.find(
          (m) => m.organizationId === organizationId && m.userId === userId
        )
        return row ? withRefs(row) : null
      },
      createMembership: async (data: Omit<Membership, 'active'>) =>
        void store.memberships.push({ ...data, active: true }),
      createSession: async (data: {
        id: string
        userId: string
        organizationId: string
      }) => void store.sessions.push(data),
    },
  }
})

import {
  resetOidcCachesForTest,
  beginOidcSignIn,
  completeOidcSignIn,
} from './oidc.js'

let server: Server
let issuer: string
let privateKey: CryptoKey
let jwk: JWK
let nextClaims: Record<string, unknown>
let tokenStatus = 200
let tokenAudience = 'projects'
let lastTokenBody: URLSearchParams | undefined

const env = () => ({
  AUTH_PROVIDER: 'oidc',
  IDENTITY_PROVIDER: 'local',
  LOCAL_AUTH_SECRET: 'x'.repeat(40),
  PROJECTS_PUBLIC_URL: 'http://localhost:3008',
  OIDC_ISSUER_URL: issuer,
  OIDC_CLIENT_ID: 'projects',
  OIDC_CLIENT_SECRET: 'secret',
})

async function idToken(claims: Record<string, unknown>, audience = 'projects') {
  return new SignJWT(claims)
    .setProtectedHeader({ alg: 'RS256', kid: 'k1' })
    .setIssuer(issuer)
    .setAudience(audience)
    .setIssuedAt()
    .setExpirationTime('5m')
    .sign(privateKey)
}

/** Runs begin → provider → complete, returning what a browser would carry. */
async function start() {
  process.env.LOCAL_AUTH_SECRET = 'x'.repeat(40)
  const begin = await beginOidcSignIn('/projects', env())
  const url = new URL(begin.authorizationUrl)
  return {
    transaction: begin.transaction,
    state: url.searchParams.get('state')!,
    nonce: url.searchParams.get('nonce')!,
    url,
  }
}

beforeAll(async () => {
  const pair = await generateKeyPair('RS256')
  privateKey = pair.privateKey
  jwk = {
    ...(await exportJWK(pair.publicKey)),
    kid: 'k1',
    alg: 'RS256',
    use: 'sig',
  }
  server = createServer(async (req, res) => {
    const json = (value: unknown, status = 200) => {
      res.writeHead(status, { 'content-type': 'application/json' })
      res.end(JSON.stringify(value))
    }
    if (req.url === '/.well-known/openid-configuration')
      return json({
        issuer,
        authorization_endpoint: issuer + '/authorize',
        token_endpoint: issuer + '/token',
        jwks_uri: issuer + '/jwks',
      })
    if (req.url === '/jwks') return json({ keys: [jwk] })
    if (req.url === '/token') {
      const chunks: Buffer[] = []
      for await (const chunk of req) chunks.push(chunk as Buffer)
      lastTokenBody = new URLSearchParams(Buffer.concat(chunks).toString())
      if (tokenStatus !== 200)
        return json({ error: 'invalid_grant' }, tokenStatus)
      return json({ id_token: await idToken(nextClaims, tokenAudience) })
    }
    res.writeHead(404).end()
  })
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve))
  issuer = `http://127.0.0.1:${(server.address() as AddressInfo).port}`
})
afterAll(() => void server.close())

beforeEach(() => {
  resetOidcCachesForTest()
  store.users.length = 0
  store.links.length = 0
  store.memberships.length = 0
  store.sessions.length = 0
  store.organizations.length = 0
  store.organizations.push({ id: 'org_1', active: true })
  tokenStatus = 200
  tokenAudience = 'projects'
  lastTokenBody = undefined
})

function claims(start: { nonce: string }, over: Record<string, unknown> = {}) {
  return {
    sub: 'subject-1',
    email: 'Ada@Example.com',
    email_verified: true,
    name: 'Ada',
    nonce: start.nonce,
    ...over,
  }
}

describe('OIDC sign-in', () => {
  it('builds a PKCE authorization request', async () => {
    const attempt = await start()
    expect(attempt.url.origin + attempt.url.pathname).toBe(
      issuer + '/authorize'
    )
    expect(attempt.url.searchParams.get('code_challenge_method')).toBe('S256')
    expect(attempt.url.searchParams.get('redirect_uri')).toBe(
      'http://localhost:3008/callback'
    )
    expect(attempt.url.searchParams.get('scope')).toBe('openid email profile')
  })

  it('links a verified email to an existing local user and signs in', async () => {
    store.users.push({
      id: 'user_1',
      email: 'ada@example.com',
      name: 'Ada',
      passwordHash: 'scrypt:x:y',
      active: true,
    })
    store.memberships.push({
      id: 'mem_1',
      organizationId: 'org_1',
      userId: 'user_1',
      role: 'admin',
      active: true,
      permissions: ['issues.view'],
    })
    const attempt = await start()
    nextClaims = claims(attempt)
    const result = await completeOidcSignIn(
      { code: 'c', state: attempt.state, transaction: attempt.transaction },
      env()
    )
    expect(result.returnTo).toBe('/projects')
    expect(store.links).toEqual([
      {
        id: expect.any(String),
        issuer,
        subject: 'subject-1',
        userId: 'user_1',
      },
    ])
    expect(lastTokenBody?.get('code_verifier')).toBeTruthy()
    expect(store.sessions).toHaveLength(1)
    expect(result.expiresAt).toBeGreaterThan(Math.floor(Date.now() / 1000))
  })

  it('does not create membership without a default organization', async () => {
    const attempt = await start()
    nextClaims = claims(attempt)
    await expect(
      completeOidcSignIn(
        { code: 'c', state: attempt.state, transaction: attempt.transaction },
        env()
      )
    ).rejects.toMatchObject({ reason: 'no-organization' })
  })

  it('creates a member in the configured default organization', async () => {
    const attempt = await start()
    nextClaims = claims(attempt)
    const result = await completeOidcSignIn(
      { code: 'c', state: attempt.state, transaction: attempt.transaction },
      { ...env(), OIDC_DEFAULT_ORGANIZATION_ID: 'org_1' }
    )
    expect(result.token).toBeTruthy()
    const member = store.memberships[0]
    expect(member.role).toBe('member')
    expect(member.permissions).toContain('issues.view')
    expect(member.permissions).not.toContain('settings.edit')
    expect(member.permissions).not.toContain('delivery.manage')
    expect(store.users[0].passwordHash).toBe('!oidc')
  })

  it('rejects an unknown default organization', async () => {
    const attempt = await start()
    nextClaims = claims(attempt)
    await expect(
      completeOidcSignIn(
        { code: 'c', state: attempt.state, transaction: attempt.transaction },
        { ...env(), OIDC_DEFAULT_ORGANIZATION_ID: 'org_missing' }
      )
    ).rejects.toMatchObject({ reason: 'no-organization' })
    expect(store.memberships).toHaveLength(0)
  })

  it('rejects a mismatched state before contacting the provider', async () => {
    const attempt = await start()
    nextClaims = claims(attempt)
    await expect(
      completeOidcSignIn(
        { code: 'c', state: 'other', transaction: attempt.transaction },
        env()
      )
    ).rejects.toMatchObject({ reason: 'state-mismatch' })
    expect(lastTokenBody).toBeUndefined()
  })

  it('rejects a tampered or expired transaction', async () => {
    const attempt = await start()
    await expect(
      completeOidcSignIn(
        {
          code: 'c',
          state: attempt.state,
          transaction: attempt.transaction + 'x',
        },
        env()
      )
    ).rejects.toMatchObject({ reason: 'invalid-transaction' })
  })

  it('rejects a wrong nonce', async () => {
    const attempt = await start()
    nextClaims = claims(attempt, { nonce: 'replayed' })
    await expect(
      completeOidcSignIn(
        { code: 'c', state: attempt.state, transaction: attempt.transaction },
        env()
      )
    ).rejects.toMatchObject({ reason: 'invalid-token' })
  })

  it('rejects an unverified email on first sign-in', async () => {
    const attempt = await start()
    nextClaims = claims(attempt, { email_verified: false })
    await expect(
      completeOidcSignIn(
        { code: 'c', state: attempt.state, transaction: attempt.transaction },
        { ...env(), OIDC_DEFAULT_ORGANIZATION_ID: 'org_1' }
      )
    ).rejects.toMatchObject({ reason: 'email-unverified' })
    expect(store.users).toHaveLength(0)
  })

  it('enforces the allowed email domains', async () => {
    const attempt = await start()
    nextClaims = claims(attempt)
    await expect(
      completeOidcSignIn(
        { code: 'c', state: attempt.state, transaction: attempt.transaction },
        {
          ...env(),
          OIDC_DEFAULT_ORGANIZATION_ID: 'org_1',
          OIDC_ALLOWED_EMAIL_DOMAINS: 'corp.test',
        }
      )
    ).rejects.toMatchObject({ reason: 'email-not-allowed' })
  })

  it('rejects an identity token issued for another client', async () => {
    const attempt = await start()
    nextClaims = claims(attempt)
    tokenAudience = 'someone-else'
    await expect(
      completeOidcSignIn(
        { code: 'c', state: attempt.state, transaction: attempt.transaction },
        env()
      )
    ).rejects.toMatchObject({ reason: 'invalid-token' })
  })

  it('reports a rejected code exchange as a provider error', async () => {
    const attempt = await start()
    nextClaims = claims(attempt)
    tokenStatus = 400
    await expect(
      completeOidcSignIn(
        { code: 'c', state: attempt.state, transaction: attempt.transaction },
        env()
      )
    ).rejects.toMatchObject({ reason: 'provider-error' })
  })

  it('does not require the email claim on later sign-ins', async () => {
    store.users.push({
      id: 'user_1',
      email: 'ada@example.com',
      name: 'Ada',
      passwordHash: '!oidc',
      active: true,
    })
    store.links.push({ issuer, subject: 'subject-1', userId: 'user_1' })
    store.memberships.push({
      id: 'mem_1',
      organizationId: 'org_1',
      userId: 'user_1',
      role: 'member',
      active: true,
      permissions: [],
    })
    const attempt = await start()
    nextClaims = { sub: 'subject-1', nonce: attempt.nonce }
    const result = await completeOidcSignIn(
      { code: 'c', state: attempt.state, transaction: attempt.transaction },
      env()
    )
    expect(result.token).toBeTruthy()
    expect(store.sessions).toHaveLength(1)
  })
})
