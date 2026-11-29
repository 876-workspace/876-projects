import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import {
  createFakeServiceAuthenticator,
  fakePrincipal,
} from '../../../test/fake-service-auth.js'

import { setServiceAuthenticatorForTests } from '../../../http/scoped-auth.js'

const { tenantsMod, projectsMod, grantsRepo } = vi.hoisted(() => ({
  tenantsMod: { resolveTenant: vi.fn() },
  projectsMod: { resolveProject: vi.fn() },
  grantsRepo: { resolveActiveGrant: vi.fn() },
}))

vi.mock('../../tenants/index.js', () => tenantsMod)
vi.mock('../../projects/index.js', () => projectsMod)
vi.mock('../client-grants.repository.js', () => grantsRepo)

const { requireContactPortalAccess, requirePortalGrant } = await import('../portal-auth.js')

const tenant = { id: 'ten_alpha' }
const project = { id: 'prj_alpha' }
const grant = {
  id: 'cgt_1',
  tenantId: tenant.id,
  projectId: project.id,
  userId: 'usr_client',
  allowComments: true,
  allowDiscussions: true,
  allowFiles: true,
  allowTime: true,
  allowInvoices: true,
  allowWiki: true,
  invitedBy: 'usr_owner',
  revokedAt: null,
  createdAt: 1787767200n,
  updatedAt: 1787767200n,
}

function mockReq(headers: Record<string, string>) {
  return {
    header: (name: string) => headers[name.toLowerCase()] ?? undefined,
    params: { organizationId: 'org_alpha', projectId: project.id },
  }
}

function mockRes() {
  const json = vi.fn()
  const res = {
    locals: {} as Record<string, unknown>,
    status: vi.fn(() => ({ json })),
    json,
  }
  return res
}

beforeEach(() => {
  vi.clearAllMocks()
  setServiceAuthenticatorForTests(
    createFakeServiceAuthenticator({
      'scoped-test-token': fakePrincipal({
        scopes: ['projects.platform.manage'],
      }),
      'scoped-other-token': fakePrincipal({ scopes: ['projects.unrelated'] }),
    })
  )
  tenantsMod.resolveTenant.mockResolvedValue(tenant)
  projectsMod.resolveProject.mockResolvedValue(project)
  grantsRepo.resolveActiveGrant.mockResolvedValue(grant)
})

afterEach(() => {
  setServiceAuthenticatorForTests(null)
})

describe('requirePortalGrant', () => {
  it('authorizes a live grant and exposes the portal context', async () => {
    const req = mockReq({
      'x-876-service-token': 'scoped-test-token',
      'x-user-id': 'usr_client',
    })
    const res = mockRes()
    const next = vi.fn()

    await requirePortalGrant(req as never, res as never, next)

    expect(next).toHaveBeenCalledTimes(1)
    expect(res.locals.portal).toMatchObject({
      tenantId: tenant.id,
      portalUserId: 'usr_client',
    })
    expect(grantsRepo.resolveActiveGrant).toHaveBeenCalledWith(
      tenant.id,
      project.id,
      'usr_client'
    )
  })

  it('rejects callers without the internal key', async () => {
    const req = mockReq({ 'x-user-id': 'usr_client' })
    const res = mockRes()
    const next = vi.fn()

    await requirePortalGrant(req as never, res as never, next)

    expect(next).not.toHaveBeenCalled()
    expect(res.status).toHaveBeenCalledWith(401)
    expect(res.json).toHaveBeenCalledWith(
      expect.objectContaining({ data: null })
    )
  })

  it('rejects callers without an acting user', async () => {
    const req = mockReq({ 'x-876-service-token': 'scoped-test-token' })
    const res = mockRes()
    const next = vi.fn()

    await requirePortalGrant(req as never, res as never, next)

    expect(next).not.toHaveBeenCalled()
    expect(res.status).toHaveBeenCalledWith(401)
  })

  it('reads a revoked grant as 404 so grant existence never leaks', async () => {
    grantsRepo.resolveActiveGrant.mockResolvedValue(null)
    const req = mockReq({
      'x-876-service-token': 'scoped-test-token',
      'x-user-id': 'usr_client',
    })
    const res = mockRes()
    const next = vi.fn()

    await requirePortalGrant(req as never, res as never, next)

    expect(next).not.toHaveBeenCalled()
    expect(res.status).toHaveBeenCalledWith(404)
    expect(res.json).toHaveBeenCalledWith(
      expect.objectContaining({ data: null })
    )
  })

  it('reads grants for other projects as 404', async () => {
    projectsMod.resolveProject.mockResolvedValue(null)
    const req = mockReq({
      'x-876-service-token': 'scoped-test-token',
      'x-user-id': 'usr_client',
    })
    const res = mockRes()
    const next = vi.fn()

    await requirePortalGrant(req as never, res as never, next)

    expect(next).not.toHaveBeenCalled()
    expect(res.status).toHaveBeenCalledWith(404)
    expect(grantsRepo.resolveActiveGrant).not.toHaveBeenCalled()
  })

  it('passes a raw scoped key holding the platform scope', async () => {
    const req = mockReq({
      'x-876-api-key': 'scoped-test-token',
      'x-user-id': 'usr_client',
    })
    const res = mockRes()
    const next = vi.fn()

    await requirePortalGrant(req as never, res as never, next)

    expect(next).toHaveBeenCalledTimes(1)
  })

  it('rejects a scoped token without the platform scope as forbidden', async () => {
    const req = mockReq({
      'x-876-service-token': 'scoped-other-token',
      'x-user-id': 'usr_client',
    })
    const res = mockRes()
    const next = vi.fn()

    await requirePortalGrant(req as never, res as never, next)

    expect(next).not.toHaveBeenCalled()
    expect(res.status).toHaveBeenCalledWith(403)
  })

  it('refuses the legacy shared internal key', async () => {
    const req = mockReq({
      'x-internal-key': 'test-internal-key',
      'x-user-id': 'usr_client',
    })
    const res = mockRes()
    const next = vi.fn()

    await requirePortalGrant(req as never, res as never, next)

    expect(next).not.toHaveBeenCalled()
    expect(res.status).toHaveBeenCalledWith(401)
  })

  it('isolates tenants: a grant from another tenant never authorizes', async () => {
    tenantsMod.resolveTenant.mockImplementation(async (orgId: string) =>
      orgId === 'org_beta' ? { id: 'ten_beta' } : tenant
    )
    grantsRepo.resolveActiveGrant.mockImplementation(
      async (tenantId: string) => (tenantId === tenant.id ? grant : null)
    )
    const req = {
      header: (name: string) =>
        ({
          'x-876-service-token': 'scoped-test-token',
          'x-user-id': 'usr_client',
        })[name.toLowerCase()],
      params: { organizationId: 'org_beta', projectId: project.id },
    }
    const res = mockRes()
    const next = vi.fn()

    await requirePortalGrant(req as never, res as never, next)

    expect(grantsRepo.resolveActiveGrant).toHaveBeenCalledWith(
      'ten_beta',
      project.id,
      'usr_client'
    )
    expect(next).not.toHaveBeenCalled()
    expect(res.status).toHaveBeenCalledWith(404)
  })
})

describe('contact project portal', () => {
  const contact = { contactId: 'con_contact', billingCustomerId: 'cus_contact', capabilities: new Set(['view']) }
  const resolve = vi.fn()
  const guard = requireContactPortalAccess(resolve, 'usr_portal_author')

  it('uses the resolved contact and configured author even with an acting-user header', async () => {
    resolve.mockResolvedValue(contact)
    const req = mockReq({
      'x-876-service-token': 'scoped-test-token',
      'x-contact-session': 'contact-session',
      'x-user-id': 'usr_impersonator',
    })
    const res = mockRes()
    const next = vi.fn()

    await guard(req as never, res as never, next)

    expect(next).toHaveBeenCalledOnce()
    expect(resolve).toHaveBeenCalledWith(req, {
      organizationId: 'org_alpha',
      tenantId: tenant.id,
      projectId: project.id,
    })
    expect(res.locals.portal).toMatchObject({ contact, portalUserId: 'usr_portal_author' })
    expect(grantsRepo.resolveActiveGrant).not.toHaveBeenCalled()
  })

  it('conceals a missing or revoked contact grant without falling back to the user grant', async () => {
    resolve.mockResolvedValue(null)
    const req = mockReq({
      'x-876-service-token': 'scoped-test-token',
      'x-user-id': 'usr_client',
    })
    const res = mockRes()
    const next = vi.fn()

    await guard(req as never, res as never, next)

    expect(next).not.toHaveBeenCalled()
    expect(res.status).toHaveBeenCalledWith(404)
    expect(grantsRepo.resolveActiveGrant).not.toHaveBeenCalled()
  })

  it.each([
    [undefined, 401],
    ['scoped-other-token', 403],
  ])('rejects credentials without platform management scope before resolving access', async (token, status) => {
    const req = mockReq(token ? { 'x-876-service-token': token } : {})
    const res = mockRes()
    const next = vi.fn()

    await guard(req as never, res as never, next)

    expect(res.status).toHaveBeenCalledWith(status)
    expect(resolve).not.toHaveBeenCalled()
    expect(next).not.toHaveBeenCalled()
  })
})
