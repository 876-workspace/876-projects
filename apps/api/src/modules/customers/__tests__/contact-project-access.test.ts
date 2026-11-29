import { describe, expect, it } from 'vitest'

import { resolveProjectAccess } from '../contact-access.guard.js'
import { createHarness, T1, type Harness } from './contact-harness.js'

function grant(h: Harness, over: Record<string, unknown>) {
  h.state.contactAccess.push({
    id: `cax_${h.state.contactAccess.length + 1}`, tenantId: T1, contactId: 'con_req', billingCustomerId: 'cus_1',
    scopeType: 'engagement', scopeId: 'eng_1', capabilities: ['view'], expiresAt: null, revokedAt: null,
    invitedByUserId: 'user_ops', createdAt: 1n, updatedAt: 1n, ...over,
  })
}
const resolve = (h: Harness, contactId = 'con_req', tenantId = T1) =>
  resolveProjectAccess(h.db as never, tenantId, contactId, 'cus_1', 'prj_1', Math.floor(Date.now() / 1000))

describe('project access from ContactAccess', () => {
  it('reaches a project through an engagement grant or a project grant', async () => {
    const h = createHarness()
    grant(h, {})
    grant(h, { scopeType: 'project', scopeId: 'prj_1', capabilities: ['comment'] })
    expect([...(await resolve(h))!].sort()).toEqual(['comment', 'view'])
  })

  it('returns nothing for revoked, expired, other-contact, other-tenant or other-customer grants', async () => {
    const h = createHarness()
    grant(h, { revokedAt: 5n })
    grant(h, { expiresAt: 5n, capabilities: ['comment'] })
    grant(h, { contactId: 'con_other', billingCustomerId: 'cus_2' })
    grant(h, { billingCustomerId: 'cus_2', capabilities: ['view_invoices'] })
    expect(await resolve(h)).toBeNull()
    grant(h, {})
    expect(await resolve(h)).not.toBeNull()
    expect(await resolve(h, 'con_req', 'ten_2')).toBeNull()
  })

  it('does not merge grants from another customer on the same project', async () => {
    const h = createHarness()
    h.state.customerProjectLinks.push({ tenantId: T1, projectId: 'prj_1', billingCustomerId: 'cus_2' })
    grant(h, {})
    grant(h, { billingCustomerId: 'cus_2', scopeType: 'project', scopeId: 'prj_1', capabilities: ['view_invoices'] })
    expect(await resolve(h)).toEqual(new Set(['view']))
  })
})
