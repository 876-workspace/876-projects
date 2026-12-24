import { describe, expect, it, vi } from 'vitest'

import { createContactAccessService } from '../contact-access.service.js'
import { createContactSessionService } from '../contact-session.service.js'
import { getError } from '../kernel/errors.js'
import {
  createHarness,
  T1,
  T2,
  withServer,
  type Harness,
} from './contact-harness.js'

const OPERATOR = { 'x-internal-user': 'user_ops', 'x-service': 'ok' }
const FAR = 4_000_000_000

vi.mock('../../tenants/tenants.repository.js', () => ({
  retrieveByOrganization: async (organizationId: string) =>
    organizationId === 'org_1' ? { id: 'ten_1' } : null,
}))

function service(h: Harness) {
  return createContactAccessService({
    billing: h.billing,
    prisma: h.db as never,
    sessions: createContactSessionService({
      billing: h.billing,
      prisma: h.db as never,
      mailer: h.mailer,
    }),
  })
}

const human = { userId: 'user_ops' }

describe('contact access management', () => {
  it('invites a Billing contact, stores capabilities and sends a sign-in link', async () => {
    const h = createHarness()
    const result = await service(h).invite(
      'org_1',
      {
        contactId: 'con_req',
        billingCustomerId: 'cus_1',
        scopeType: 'engagement',
        scopeId: 'eng_1',
        capabilities: ['view', 'request'],
      },
      human
    )
    expect(result.error).toBeNull()
    expect(result.data?.linkSent).toBe(true)
    expect(result.data?.access).toMatchObject({
      contactId: 'con_req',
      capabilities: ['view', 'request'],
      revokedAt: null,
      invitedByUserId: 'user_ops',
    })
    expect(h.sent).toHaveLength(1)
    expect(h.sent[0]?.email).toBe('rae@client.example')
  })

  it('rejects contacts that Billing does not confirm under the customer', async () => {
    const h = createHarness()
    const base = {
      billingCustomerId: 'cus_1',
      scopeType: 'engagement' as const,
      scopeId: 'eng_1',
      capabilities: ['view' as const],
    }
    // A contact of a different customer is not a contact of cus_1.
    const foreign = await service(h).invite(
      'org_1',
      { ...base, contactId: 'con_other' },
      human
    )
    expect(foreign.error?.code).toBe('projects/customers-contact-not-found')
    const unknownCustomer = await service(h).invite(
      'org_1',
      { ...base, contactId: 'con_req', billingCustomerId: 'cus_missing' },
      human
    )
    expect(unknownCustomer.error?.code).toBe(
      'projects/customers-billing-customer-not-found'
    )
    expect(h.state.contactAccess).toHaveLength(0)
  })

  it('never grants a scope that belongs to another customer', async () => {
    const h = createHarness()
    const result = await service(h).invite(
      'org_1',
      {
        contactId: 'con_req',
        billingCustomerId: 'cus_1',
        scopeType: 'engagement',
        scopeId: 'eng_2',
        capabilities: ['view'],
      },
      human
    )
    expect(result.error?.code).toBe(
      'projects/customers-contact-access-invalid-scope'
    )
    const project = await service(h).invite(
      'org_1',
      {
        contactId: 'con_other',
        billingCustomerId: 'cus_2',
        scopeType: 'project',
        scopeId: 'prj_1',
        capabilities: ['view'],
      },
      human
    )
    expect(project.error?.code).toBe(
      'projects/customers-contact-access-invalid-scope'
    )
  })

  it('keeps direct project grants within the actor’s read and write scope', async () => {
    const h = createHarness()
    const access = service(h)
    const input = {
      contactId: 'con_req',
      billingCustomerId: 'cus_1',
      scopeType: 'project' as const,
      scopeId: 'prj_1',
      capabilities: ['view' as const],
    }
    const restricted = {
      ...human,
      authorizeProject: vi.fn(async () => getError('projects/forbidden')),
    }
    expect((await access.invite('org_1', input, restricted)).error?.code).toBe(
      'projects/forbidden'
    )

    const created = await access.invite('org_1', input, human)
    const id = created.data!.access.id
    expect((await access.list('org_1', {}, [])).data?.items).toEqual([])
    expect(
      (await access.list('org_1', {}, ['prj_1'])).data?.items
    ).toHaveLength(1)
    expect(
      (
        await access.update(
          'org_1',
          id,
          { capabilities: ['comment'] },
          restricted
        )
      ).error?.code
    ).toBe('projects/forbidden')
    expect((await access.revoke('org_1', id, restricted)).error?.code).toBe(
      'projects/forbidden'
    )
    expect((await access.sendLink('org_1', id, restricted)).error?.code).toBe(
      'projects/forbidden'
    )
    expect(restricted.authorizeProject.mock.calls).toEqual(
      Array.from({ length: 4 }, () => ['prj_1'])
    )
    expect(h.sent).toHaveLength(1)
    expect(h.state.contactAccess[0]).toMatchObject({
      capabilities: ['view'],
      revokedAt: null,
    })
  })

  it('refuses duplicates, renews expired grants, and needs a human actor', async () => {
    const h = createHarness()
    const input = {
      contactId: 'con_req',
      billingCustomerId: 'cus_1',
      scopeType: 'engagement' as const,
      scopeId: 'eng_1',
      capabilities: ['view' as const],
    }
    expect((await service(h).invite('org_1', input, human)).error).toBeNull()
    expect((await service(h).invite('org_1', input, human)).error?.code).toBe(
      'projects/customers-contact-access-conflict'
    )
    h.state.contactAccess[0]!.expiresAt = 5n
    expect((await service(h).invite('org_1', input, human)).error).toBeNull()
    expect(
      h.state.contactAccess.filter((row) => row.revokedAt === null)
    ).toHaveLength(1)
    expect(
      (
        await service(h).invite(
          'org_1',
          { ...input, contactId: 'con_fin' },
          { userId: 'user_ops', isAgent: true }
        )
      ).error?.code
    ).toBe('projects/forbidden')
    expect(
      (await service(h).invite('org_1', { ...input, contactId: 'con_fin' }, {}))
        .error?.code
    ).toBe('projects/forbidden')
  })

  it('changes capabilities and revokes, closing sessions when nothing is left', async () => {
    const h = createHarness()
    const created = await service(h).invite(
      'org_1',
      {
        contactId: 'con_req',
        billingCustomerId: 'cus_1',
        scopeType: 'engagement',
        scopeId: 'eng_1',
        capabilities: ['view'],
      },
      human
    )
    const id = created.data!.access.id
    const updated = await service(h).update(
      'org_1',
      id,
      { capabilities: ['view', 'request'] },
      human
    )
    expect(updated.data?.capabilities).toEqual(['view', 'request'])
    h.state.contactSessions.push({
      id: 'cse_1',
      tenantId: T1,
      contactId: 'con_req',
      billingCustomerId: 'cus_1',
      tokenHash: 'x',
      expiresAt: BigInt(FAR),
      revokedAt: null,
      createdAt: 1n,
    })
    const revoked = await service(h).revoke('org_1', id, human)
    expect(revoked.data?.revokedAt).not.toBeNull()
    expect(h.state.contactSessions[0]?.revokedAt).not.toBeNull()
    expect(
      (await service(h).update('org_1', id, { capabilities: ['view'] }, human))
        .error?.code
    ).toBe('projects/customers-contact-access-not-found')
  })

  it('isolates access records by tenant', async () => {
    const h = createHarness()
    const created = await service(h).invite(
      'org_1',
      {
        contactId: 'con_req',
        billingCustomerId: 'cus_1',
        scopeType: 'engagement',
        scopeId: 'eng_1',
        capabilities: ['view'],
      },
      human
    )
    const id = created.data!.access.id
    expect((await service(h).revoke('org_2', id, human)).error?.code).toBe(
      'projects/customers-contact-access-not-found'
    )
    expect((await service(h).list('org_2')).data?.items).toHaveLength(0)
    expect(h.state.contactAccess[0]?.tenantId).toBe(T1)
    expect(T2).toBe('ten_2')
  })

  it('serves the management routes to an operator and rejects agents', async () => {
    const h = createHarness()
    await withServer(h, async (call) => {
      const invite = await call('/internal/org_1/contact-access', {
        headers: OPERATOR,
        body: {
          contactId: 'con_req',
          billingCustomerId: 'cus_1',
          scopeType: 'engagement',
          scopeId: 'eng_1',
          capabilities: ['view', 'approve_scope'],
        },
      })
      expect(invite.status).toBe(201)
      expect(invite.raw).not.toContain('token')
      const id = invite.body.data.access.id as string
      const list = await call(
        '/internal/org_1/contact-access?billingCustomerId=cus_1',
        { headers: OPERATOR }
      )
      expect(list.body.data.data).toHaveLength(1)
      const agent = await call('/internal/org_1/contact-access', {
        headers: { ...OPERATOR, 'x-agent': '1' },
        body: {
          contactId: 'con_fin',
          billingCustomerId: 'cus_1',
          scopeType: 'engagement',
          scopeId: 'eng_1',
          capabilities: ['view'],
        },
      })
      expect(agent.status).toBe(403)
      const resend = await call(
        `/internal/org_1/contact-access/${id}/send-link`,
        { headers: OPERATOR, method: 'POST', body: {} }
      )
      expect(resend.status).toBe(200)
      expect(
        (
          await call(`/internal/org_1/contact-access/${id}/revoke`, {
            headers: OPERATOR,
            method: 'POST',
            body: {},
          })
        ).body.data.revokedAt
      ).not.toBeNull()
    })
  })
})
