import express from 'express'
import request from 'supertest'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { workspaceIdentitySchema } from '@876/projects/contracts'
import { errorHandler } from '../../../http/error-handler.js'

const mocks = vi.hoisted(() => ({
  session: vi.fn(),
  isAgent: vi.fn(),
  actor: vi.fn(),
  query: vi.fn(),
  saveKey: vi.fn(),
  readKey: vi.fn(),
  identity: vi.fn(),
  read: vi.fn(),
  findKey: vi.fn(),
}))
vi.mock('../../../http/session-auth.js', () => ({
  getSessionPrincipal: mocks.session,
}))
vi.mock('../../../http/person-attestation.js', () => ({
  isAgentRequest: mocks.isAgent,
}))
vi.mock('../../software/project-access.js', () => ({
  resolveProjectActor: mocks.actor,
}))
vi.mock('../../../db/index.js', () => ({
  prisma: {
    tenant: { findUnique: mocks.read },
    workspaceUrlKey: { findFirst: mocks.findKey },
    $transaction: async (fn: (tx: unknown) => Promise<unknown>) =>
      fn({
        $queryRaw: mocks.query,
        workspaceUrlKey: {
          createMany: mocks.saveKey,
          findUnique: mocks.readKey,
        },
        workspaceIdentity: { upsert: mocks.identity },
      }),
  },
}))
import * as controller from '../workspace-identity.controller.js'

const app = express()
app.use(express.json())
app.get('/:organizationId/workspace-identity', controller.read)
app.put('/:organizationId/workspace-identity', controller.write)
app.get('/:organizationId/workspace-links/:key', controller.resolveLink)
app.use(errorHandler)
const url = '/org-a/workspace-identity'
const input = { name: 'Studio', icon: 'star', urlKey: 'my-studio' }

beforeEach(() => {
  vi.resetAllMocks()
  mocks.session.mockReturnValue({
    organizationId: 'org-a',
    userId: 'usr',
    permissions: ['settings.edit'],
  })
  mocks.actor.mockResolvedValue({
    kind: 'person',
    userId: 'usr',
    isAdmin: true,
  })
  mocks.query.mockResolvedValue([{ id: 'tenant-a' }])
  mocks.readKey.mockResolvedValue({ tenantId: 'tenant-a' })
  mocks.identity.mockResolvedValue(input)
  mocks.read.mockResolvedValue({ workspaceIdentity: input })
})

describe('Projects workspace identity ownership and URL mapping', () => {
  it('validates and normalizes URL keys and rejects malformed identifiers and unsafe icons', () => {
    expect(
      workspaceIdentitySchema.parse({ ...input, urlKey: ' My-Studio ' })
    ).toEqual(input)
    for (const urlKey of [
      'https://x',
      'ab',
      'one--two',
      'login',
      'studio/web',
      'a'.repeat(49),
    ]) {
      expect(
        workspaceIdentitySchema.safeParse({ ...input, urlKey }).success
      ).toBe(false)
    }
    expect(
      workspaceIdentitySchema.safeParse({
        ...input,
        icon: 'https://foreign.test/img',
      }).success
    ).toBe(false)
    expect(
      workspaceIdentitySchema.safeParse({ ...input, name: 'Hidden\u202e name' })
        .success
    ).toBe(false)
  })

  it('requires a verified matching user, org admin and permission before writing', async () => {
    mocks.session.mockReturnValueOnce(null)
    expect(
      (await request(app).put(url).set('x-actor-user-id', 'usr').send(input))
        .status
    ).toBe(403)
    mocks.session.mockReturnValueOnce({
      organizationId: 'org-b',
      userId: 'usr',
      permissions: ['settings.edit'],
    })
    expect((await request(app).put(url).send(input)).status).toBe(403)
    mocks.actor.mockResolvedValueOnce({
      kind: 'person',
      userId: 'usr',
      isAdmin: false,
    })
    expect((await request(app).put(url).send(input)).status).toBe(403)
    mocks.session.mockReturnValueOnce({
      organizationId: 'org-a',
      userId: 'usr',
      permissions: ['settings.view'],
    })
    expect((await request(app).put(url).send(input)).status).toBe(403)
    mocks.isAgent.mockReturnValueOnce(true)
    expect((await request(app).put(url).send(input)).status).toBe(403)
    expect(mocks.query).not.toHaveBeenCalled()
  })

  it('reserves the new key and updates only the authorized tenant inside one transaction', async () => {
    const response = await request(app)
      .put(url)
      .send({ ...input, urlKey: 'MY-STUDIO' })
    expect(response.body.data).toEqual({ identity: input })
    expect(mocks.query.mock.calls[0][1]).toBe('org-a')
    expect(mocks.saveKey).toHaveBeenCalledWith({
      data: { key: 'my-studio', tenantId: 'tenant-a' },
      skipDuplicates: true,
    })
    expect(mocks.identity).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { tenantId: 'tenant-a' },
        update: input,
      })
    )
  })

  it('does not rename anything when a current or historical key belongs to another workspace', async () => {
    mocks.readKey.mockResolvedValueOnce({ tenantId: 'tenant-b' })
    const response = await request(app).put(url).send(input)
    expect(response.status).toBe(409)
    expect(response.body.error.code).toBe(
      'projects/workspace-url-key-unavailable'
    )
    expect(mocks.identity).not.toHaveBeenCalled()
  })

  it('leaves existing workspaces without overrides unchanged', async () => {
    mocks.read.mockResolvedValueOnce(null)
    expect((await request(app).get(url)).body.data).toEqual({ identity: null })
    expect(mocks.read.mock.calls[0][0].where).toEqual({
      organizationId: 'org-a',
    })
  })

  it('resolves aliases only inside the verified organization', async () => {
    mocks.findKey.mockResolvedValueOnce({
      tenant: { workspaceIdentity: { urlKey: 'current' } },
    })
    expect(
      (await request(app).get('/org-a/workspace-links/old-key')).body.data
    ).toEqual({ canonicalKey: 'current' })
    expect(mocks.findKey.mock.calls[0][0].where).toEqual({
      key: 'old-key',
      tenant: { organizationId: 'org-a' },
    })
    mocks.findKey.mockResolvedValueOnce(null)
    expect(
      (await request(app).get('/org-a/workspace-links/foreign-key')).status
    ).toBe(404)
    expect(
      (await request(app).get('/org-b/workspace-links/old-key')).status
    ).toBe(403)
    expect(mocks.findKey).toHaveBeenCalledTimes(2)
  })
})
