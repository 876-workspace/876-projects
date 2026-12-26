import { createServer, type Server } from 'node:http'
import { mkdtemp, rm } from 'node:fs/promises'
import { readdirSync, readFileSync } from 'node:fs'
import type { AddressInfo } from 'node:net'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { SignJWT, exportJWK, generateKeyPair, type JWK } from 'jose'
import {
  afterAll,
  afterEach,
  beforeAll,
  beforeEach,
  describe,
  expect,
  it,
  vi,
} from 'vitest'

const { billingRepo, identityRepo, storageRepo, workRepo, s3Sign, s3Send } =
  vi.hoisted(() => ({
    billingRepo: { get: vi.fn(), create: vi.fn() },
    identityRepo: {
      userByExternalIdentity: vi.fn(),
      linkExternalIdentity: vi.fn(),
      createUser: vi.fn(),
      userByEmail: vi.fn(),
      organization: vi.fn(),
      routingMemberships: vi.fn(),
      membership: vi.fn(),
      createMembership: vi.fn(),
      createSession: vi.fn(),
      session: vi.fn(),
    },
    storageRepo: {
      get: vi.fn(),
      upload: vi.fn(),
      create: vi.fn(),
      save: vi.fn(),
      links: vi.fn(),
      link: vi.fn(),
      createLink: vi.fn(),
      deleteLink: vi.fn(),
    },
    workRepo: {
      get: vi.fn(),
      list: vi.fn(),
      save: vi.fn(),
      remove: vi.fn(),
    },
    s3Sign: vi.fn(),
    s3Send: vi.fn(),
  }))

vi.mock('./billing/local.repository.js', () => ({
  localInvoiceRepository: billingRepo,
}))
vi.mock('./identity/local.repository.js', () => ({
  localIdentityRepository: identityRepo,
}))
vi.mock('./storage/local.repository.js', () => ({
  localFileRepository: storageRepo,
}))
vi.mock('./work/local.repository.js', () => ({
  localWorkRepository: workRepo,
}))
vi.mock('@aws-sdk/client-s3', () => {
  const command = (name: string) =>
    class {
      readonly name = name
      constructor(readonly input: Record<string, unknown>) {}
    }
  return {
    S3Client: class {
      send = s3Send
    },
    PutObjectCommand: command('Put'),
    GetObjectCommand: command('Get'),
    HeadObjectCommand: command('Head'),
    DeleteObjectCommand: command('Delete'),
  }
})
vi.mock('@aws-sdk/s3-request-presigner', () => ({ getSignedUrl: s3Sign }))

import {
  deletedResourceLinkSchema,
  resourceLinkSchema,
} from '@876/projects/shared/storage/types/resource-links'
import { billingLocal } from './billing/local.js'
import { createLocalSession } from './identity/local-auth.js'
import {
  beginOidcSignIn,
  completeOidcSignIn,
  resetOidcCachesForTest,
} from './identity/oidc.js'
import { putLocalFile, storageLocal } from './storage/local.js'
import { resetS3ClientsForTest, storageS3 } from './storage/s3.js'
import { workLocal } from './work/local.js'
import { createLocalAdminIds } from '../scripts/seed-local-admin.js'
import { providers, setProvidersForTest } from './index.js'

const providersDirectory = path.dirname(fileURLToPath(import.meta.url))
const seedAdminFile = path.resolve(
  providersDirectory,
  '../scripts/seed-local-admin.ts'
)
const UUIDV7_HEX = /^[0-9a-f]{12}7[0-9a-f]{3}[89ab][0-9a-f]{15}$/

function expectUuidV7(id: string, prefix: string) {
  expect(id).toMatch(new RegExp(`^${prefix}_[0-9a-f]{32}$`))
  expect(id.slice(prefix.length + 1)).toMatch(UUIDV7_HEX)
}

function sourceFiles(directory: string): string[] {
  return readdirSync(directory, { withFileTypes: true }).flatMap((entry) => {
    const file = path.join(directory, entry.name)
    if (entry.isDirectory()) return sourceFiles(file)
    return /\.ts$/.test(entry.name) && !/\.test\.ts$/.test(entry.name)
      ? [file]
      : []
  })
}

/** A token identifier (a JWT `jti`), not a database record ID: it stays random. */
const RANDOM_UUID_ALLOWED = new Set(['identity/local-service.ts'])

describe('provider and local seed record IDs', () => {
  let oidcServer: Server
  let issuer: string
  let privateKey: CryptoKey
  let jwk: JWK
  let nextClaims: Record<string, unknown>
  let storageDir: string

  beforeAll(async () => {
    const pair = await generateKeyPair('RS256')
    privateKey = pair.privateKey
    jwk = {
      ...(await exportJWK(pair.publicKey)),
      kid: 'k1',
      alg: 'RS256',
      use: 'sig',
    }
    oidcServer = createServer(async (req, res) => {
      const json = (value: unknown) => {
        res.writeHead(200, { 'content-type': 'application/json' })
        res.end(JSON.stringify(value))
      }
      if (req.url === '/.well-known/openid-configuration')
        return json({
          issuer,
          authorization_endpoint: `${issuer}/authorize`,
          token_endpoint: `${issuer}/token`,
          jwks_uri: `${issuer}/jwks`,
        })
      if (req.url === '/jwks') return json({ keys: [jwk] })
      if (req.url === '/token') {
        const token = await new SignJWT(nextClaims)
          .setProtectedHeader({ alg: 'RS256', kid: 'k1' })
          .setIssuer(issuer)
          .setAudience('projects')
          .setIssuedAt()
          .setExpirationTime('5m')
          .sign(privateKey)
        return json({ id_token: token })
      }
      res.writeHead(404).end()
    })
    await new Promise<void>((resolve) =>
      oidcServer.listen(0, '127.0.0.1', resolve)
    )
    issuer = `http://127.0.0.1:${(oidcServer.address() as AddressInfo).port}`
  })

  afterAll(() => void oidcServer.close())

  beforeEach(async () => {
    vi.clearAllMocks()
    resetOidcCachesForTest()
    resetS3ClientsForTest()
    storageDir = await mkdtemp(path.join(tmpdir(), '876-provider-ids-'))
    vi.stubEnv('LOCAL_STORAGE_DIR', storageDir)
    vi.stubEnv('LOCAL_STORAGE_URL', 'https://projects.example.org')
    vi.stubEnv('LOCAL_AUTH_SECRET', 'a-local-secret-that-is-at-least-32-bytes')
    vi.stubEnv('S3_BUCKET', 'projects-files')
    vi.stubEnv('S3_REGION', 'auto')
    vi.stubEnv('S3_ACCESS_KEY_ID', 'access')
    vi.stubEnv('S3_SECRET_ACCESS_KEY', 'secret')
    s3Sign.mockImplementation(
      async (_client: unknown, command: { input: { Key: string } }) =>
        `https://signed.example/${command.input.Key}`
    )
    setProvidersForTest({
      identity: {
        ...providers.identity,
        isWorkspaceMember: async () => true,
      },
    })
  })

  afterEach(async () => {
    setProvidersForTest()
    vi.unstubAllEnvs()
    await rm(storageDir, { recursive: true, force: true })
  })

  it('never builds a record ID from a UUIDv4 in providers or seed-local-admin', () => {
    const offenders = sourceFiles(providersDirectory)
      .filter((file) => /\brandomUUID\s*\(/.test(readFileSync(file, 'utf8')))
      .map((file) => path.relative(providersDirectory, file))
      .filter((file) => !RANDOM_UUID_ALLOWED.has(file))
    expect(offenders).toEqual([])
    expect(readFileSync(seedAdminFile, 'utf8')).not.toMatch(/\brandomUUID\s*\(/)
  })

  it('generates monotonic UUIDv7 IDs in local billing provider', async () => {
    billingRepo.create.mockImplementation(
      async (_org, _key, requestHash, _id, data) => ({ requestHash, data })
    )
    const client = billingLocal.createClient()
    const first = await client.invoices.create(
      'org_1',
      {
        customerId: 'cus_1',
        lines: [
          { quantity: 1, unitAmount: '100' },
          { quantity: 2, unitAmount: '200' },
        ],
      },
      { idempotencyKey: 'k1' }
    )
    const second = await client.invoices.create(
      'org_1',
      {
        customerId: 'cus_1',
        lines: [{ quantity: 1, unitAmount: '300' }],
      },
      { idempotencyKey: 'k2' }
    )
    expect(first.error).toBeNull()
    expect(second.error).toBeNull()
    expectUuidV7(first.data!.id, 'inv')
    expectUuidV7(second.data!.id, 'inv')
    expect(first.data!.id < second.data!.id).toBe(true)
    const lines = first.data!.lines ?? []
    expect(lines).toHaveLength(2)
    expectUuidV7(lines[0]!.id, 'il')
    expectUuidV7(lines[1]!.id, 'il')
    expect(lines[0]!.id < lines[1]!.id).toBe(true)
  })

  it('generates monotonic UUIDv7 IDs in local identity, OIDC and seed-local-admin', async () => {
    const users: Array<{
      id: string
      email: string
      name: string
      passwordHash: string
      active: boolean
    }> = []
    const links: Array<{
      id: string
      issuer: string
      subject: string
      userId: string
    }> = []
    const memberships: Array<{
      id: string
      organizationId: string
      userId: string
      role: string
      active: boolean
      permissions: string[]
    }> = []
    const sessions: Array<{ id: string }> = []

    identityRepo.userByExternalIdentity.mockResolvedValue(null)
    identityRepo.userByEmail.mockResolvedValue(null)
    identityRepo.createUser.mockImplementation(async (data) => {
      const created = { ...data, active: true }
      users.push(created)
      return created
    })
    identityRepo.linkExternalIdentity.mockImplementation(async (data) => {
      links.push(data)
    })
    identityRepo.routingMemberships.mockResolvedValue([])
    identityRepo.organization.mockResolvedValue({ id: 'org_1', active: true })
    identityRepo.createMembership.mockImplementation(async (data) => {
      memberships.push({ ...data, active: true })
    })
    identityRepo.membership.mockImplementation(async (orgId, userId) => {
      const m = memberships.find(
        (row) => row.organizationId === orgId && row.userId === userId
      )
      return m
        ? {
            ...m,
            user: { active: true },
            organization: { active: true },
          }
        : null
    })
    identityRepo.createSession.mockImplementation(async (data) => {
      sessions.push(data)
    })

    const env = {
      AUTH_PROVIDER: 'oidc',
      IDENTITY_PROVIDER: 'local',
      LOCAL_AUTH_SECRET: 'a-local-secret-that-is-at-least-32-bytes',
      PROJECTS_PUBLIC_URL: 'http://localhost:3008',
      OIDC_ISSUER_URL: issuer,
      OIDC_CLIENT_ID: 'projects',
      OIDC_CLIENT_SECRET: 'secret',
      OIDC_DEFAULT_ORGANIZATION_ID: 'org_1',
    }
    const begin = await beginOidcSignIn('/projects', env)
    const url = new URL(begin.authorizationUrl)
    nextClaims = {
      sub: 'sub-1',
      email: 'ada@example.com',
      email_verified: true,
      name: 'Ada',
      nonce: url.searchParams.get('nonce')!,
    }
    await completeOidcSignIn(
      {
        code: 'c1',
        state: url.searchParams.get('state')!,
        transaction: begin.transaction,
      },
      env
    )
    await createLocalSession(users[0]!.id, 'org_1')

    expectUuidV7(users[0]!.id, 'user')
    expectUuidV7(links[0]!.id, 'ext')
    expectUuidV7(memberships[0]!.id, 'mem')
    expectUuidV7(sessions[0]!.id, 'ses')
    expectUuidV7(sessions[1]!.id, 'ses')
    expect(sessions[0]!.id < sessions[1]!.id).toBe(true)

    const seedFirst = createLocalAdminIds()
    const seedSecond = createLocalAdminIds()
    expectUuidV7(seedFirst.userId, 'user')
    expectUuidV7(seedFirst.membershipId, 'mem')
    expectUuidV7(seedSecond.userId, 'user')
    expectUuidV7(seedSecond.membershipId, 'mem')
    expect(seedFirst.userId < seedSecond.userId).toBe(true)
    expect(seedFirst.membershipId < seedSecond.membershipId).toBe(true)
  })

  it('generates UUIDv7 IDs accepted by disk storage, S3 storage and resource-link schemas', async () => {
    const files = new Map<
      string,
      {
        id: string
        uploadId: string
        actorUserId: string
        expiresAt: Date
        data: unknown
      }
    >()
    storageRepo.create.mockImplementation(
      async (id, uploadId, actorUserId, expiresAt, data) => {
        files.set(id, { id, uploadId, actorUserId, expiresAt, data })
      }
    )
    storageRepo.get.mockImplementation(async (id) => files.get(id) ?? null)
    storageRepo.upload.mockImplementation(
      async (uploadId) =>
        [...files.values()].find((entry) => entry.uploadId === uploadId) ?? null
    )
    storageRepo.save.mockImplementation(async (id, data) => {
      const existing = files.get(id)
      if (existing) existing.data = data
    })
    storageRepo.createLink.mockImplementation(async (data) => ({
      ...data,
      deleted: false,
    }))
    storageRepo.link.mockImplementation(async (id) => ({
      id,
      fileId: [...files.keys()][0]!,
      appId: '876-projects',
      deleted: false,
    }))

    const uploadInput = {
      route_key: 'projects.attachment',
      owner_type: 'organization' as const,
      owner_id: 'org_1',
      actor_user_id: 'user_1',
      source_app_id: '876-projects',
      file_name: 'a.txt',
      content_type: 'text/plain',
      size_bytes: 4,
    }

    const diskClient = storageLocal.createClient()
    const u1 = await diskClient.uploads.create(uploadInput)
    expect(u1.error).toBeNull()
    expectUuidV7(u1.data!.file_id, 'file')
    expectUuidV7(u1.data!.id, 'upl')
    const storedFile = files.get(u1.data!.file_id)!.data as {
      version_id: string
    }
    expectUuidV7(storedFile.version_id, 'ver')

    await putLocalFile(u1.data!.file_id, Buffer.from('plan'), 'text/plain')
    await diskClient.uploads.complete(u1.data!.id)
    const caller = {
      sourceAppId: '876-projects',
      actorUserId: 'user_1',
      actorOrgId: 'org_1',
    }
    const link = await diskClient.resourceLinks.create(
      {
        file_id: u1.data!.file_id,
        app_id: '876-projects',
        resource_type: 'issue',
        resource_id: 'iss_1',
        relation: 'attachment',
        owner_type: 'organization',
        owner_id: 'org_1',
        actor_user_id: 'user_1',
      },
      caller
    )
    expect(link.error).toBeNull()
    const parsedLink = resourceLinkSchema.parse(link.data)
    expectUuidV7(parsedLink.id, 'rlink')
    const deleted = await diskClient.resourceLinks.delete(parsedLink.id, caller)
    expect(deletedResourceLinkSchema.parse(deleted.data).id).toBe(parsedLink.id)

    const s3Client = storageS3.createClient()
    const u2 = await s3Client.uploads.create(uploadInput)
    expect(u2.error).toBeNull()
    expectUuidV7(u2.data!.file_id, 'file')
    expect(u1.data!.file_id < u2.data!.file_id).toBe(true)
  })

  it('generates monotonic UUIDv7 IDs in local work provider without prefix collisions', async () => {
    const records = new Map<
      string,
      { organizationId: string; kind: string; parentId?: string; data: object }
    >()
    workRepo.save.mockImplementation(async (org, kind, id, data, parentId) =>
      records.set(id, { organizationId: org, kind, parentId, data })
    )
    workRepo.get.mockImplementation(async (org, kind, id, parentId) => {
      const row = records.get(id)
      return row &&
        row.organizationId === org &&
        row.kind === kind &&
        (!parentId || row.parentId === parentId)
        ? row
        : null
    })
    workRepo.list.mockImplementation(async (org, kind, parentId) =>
      [...records.values()].filter(
        (row) =>
          row.organizationId === org &&
          row.kind === kind &&
          (!parentId || row.parentId === parentId)
      )
    )

    const client = workLocal.workClient()
    const cal1 = await client.calendars.ensurePrimary('org_1', {
      userId: 'user_1',
      timeZone: 'UTC',
    })
    const cal2 = await client.calendars.ensurePrimary('org_1', {
      userId: 'user_2',
      timeZone: 'UTC',
    })
    expectUuidV7(cal1.data!.id, 'cal')
    expectUuidV7(cal2.data!.id, 'cal')
    expect(cal1.data!.id < cal2.data!.id).toBe(true)

    const record = { context: workLocal.projectsProjectWorkContext('prj_1') }
    const acting = { ...record, actingUserId: 'user_1' }
    const evt = await client.events.create(
      'org_1',
      {
        calendarId: cal1.data!.id,
        title: 'Sync',
        allDay: true,
        startDate: '2026-11-25',
        endDate: '2026-11-25',
        createdBy: 'user_1',
      },
      record
    )
    expectUuidV7(evt.data!.id, 'wevt')

    const rule = await client.events.recurrence.set(
      'org_1',
      evt.data!.id,
      { frequency: 'WEEKLY', timeZone: 'UTC' },
      acting
    )
    expectUuidV7(rule.data!.id, 'rrl')

    const participant = await client.eventParticipants.create(
      'org_1',
      evt.data!.id,
      { kind: 'USER', participantId: 'user_1' },
      acting
    )
    expectUuidV7(participant.data!.id, 'evp')

    const reminder = await client.reminders.create(
      'org_1',
      {
        title: 'Ping',
        userId: 'user_1',
        createdBy: 'user_1',
        remindAt: 1795500000,
      },
      acting
    )
    expectUuidV7(reminder.data!.id, 'rem')
  })
})
