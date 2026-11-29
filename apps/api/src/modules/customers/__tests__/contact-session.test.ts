import { describe, expect, it } from 'vitest'

import {
  createContactSessionService,
  hashContactToken,
  LOGIN_LINK_MAX_PER_WINDOW,
} from '../contact-session.service.js'
import { createHarness, T1, type Harness, type Row } from './contact-harness.js'

function grant(h: Harness, over: Record<string, unknown> = {}) {
  const row: Row = { id: `cax_${h.state.contactAccess.length + 1}`, tenantId: T1, contactId: 'con_req', billingCustomerId: 'cus_1', scopeType: 'engagement', scopeId: 'eng_1', capabilities: ['view'], expiresAt: null, revokedAt: null, invitedByUserId: 'user_ops', createdAt: 1n, updatedAt: 1n, ...over }
  h.state.contactAccess.push(row)
  return row
}

function sessions(h: Harness) {
  return createContactSessionService({ billing: h.billing, prisma: h.db as never, mailer: h.mailer })
}

const target = { contactId: 'con_req', billingCustomerId: 'cus_1' }

describe('contact magic-link session', () => {
  it('stores only a hash of the token and mails the raw token once', async () => {
    const h = createHarness()
    grant(h)
    const issued = await sessions(h).issueLoginLink('org_1', target)
    expect(issued.error).toBeNull()
    expect(h.sent).toHaveLength(1)
    const token = h.sent[0]!.token
    const stored = h.state.contactLoginTokens[0]!
    expect(stored.tokenHash).toBe(hashContactToken(token))
    expect(Object.values(stored).map(String).join('|')).not.toContain(token)
    expect(JSON.stringify(issued)).not.toContain(token)
  })

  it('exchanges a link for a session exactly once', async () => {
    const h = createHarness()
    grant(h)
    await sessions(h).issueLoginLink('org_1', target)
    const token = h.sent[0]!.token
    const first = await sessions(h).verifyLoginLink('org_1', token)
    expect(first.error).toBeNull()
    expect(first.data).toMatchObject({ contactId: 'con_req', billingCustomerId: 'cus_1' })
    expect(h.state.contactSessions[0]!.tokenHash).toBe(hashContactToken(first.data!.sessionToken))
    expect(h.state.contactSessions[0]!.tokenHash).not.toBe(first.data!.sessionToken)
    const second = await sessions(h).verifyLoginLink('org_1', token)
    expect(second.error?.code).toBe('projects/customers-portal-link-invalid')
    expect(h.state.contactSessions).toHaveLength(1)
  })

  it('rejects expired, unknown and cross-tenant links', async () => {
    const h = createHarness()
    grant(h)
    await sessions(h).issueLoginLink('org_1', target)
    const token = h.sent[0]!.token
    expect((await sessions(h).verifyLoginLink('org_1', 'not-a-token')).error?.code).toBe('projects/customers-portal-link-invalid')
    expect((await sessions(h).verifyLoginLink('org_2', token)).error?.code).toBe('projects/customers-portal-link-invalid')
    h.state.contactLoginTokens[0]!.expiresAt = 5n
    expect((await sessions(h).verifyLoginLink('org_1', token)).error?.code).toBe('projects/customers-portal-link-invalid')
    expect(h.state.contactSessions).toHaveLength(0)
  })

  it('refuses a link once the access was revoked, and refuses to issue without access', async () => {
    const h = createHarness()
    const access = grant(h)
    await sessions(h).issueLoginLink('org_1', target)
    access.revokedAt = 9n
    expect((await sessions(h).verifyLoginLink('org_1', h.sent[0]!.token)).error?.code).toBe('projects/customers-portal-link-invalid')
    expect((await sessions(h).issueLoginLink('org_1', target)).error?.code).toBe('projects/customers-contact-access-not-found')
  })

  it('rate limits link issue per contact', async () => {
    const h = createHarness()
    grant(h)
    for (let index = 0; index < LOGIN_LINK_MAX_PER_WINDOW; index += 1)
      expect((await sessions(h).issueLoginLink('org_1', target)).error).toBeNull()
    expect((await sessions(h).issueLoginLink('org_1', target)).error?.code).toBe('projects/customers-portal-link-rate-limited')
    expect(h.sent).toHaveLength(LOGIN_LINK_MAX_PER_WINDOW)
  })

  it('does not leave a usable token when delivery fails', async () => {
    const h = createHarness()
    grant(h)
    h.mailer.fail = true
    const result = await sessions(h).issueLoginLink('org_1', target)
    expect(result.error?.code).toBe('projects/customers-mailer-unavailable')
    expect(h.state.contactLoginTokens[0]!.usedAt).not.toBeNull()
  })

  it('resolves sessions only while live and in the issuing tenant', async () => {
    const h = createHarness()
    grant(h)
    await sessions(h).issueLoginLink('org_1', target)
    const { sessionToken } = (await sessions(h).verifyLoginLink('org_1', h.sent[0]!.token)).data!
    expect((await sessions(h).resolveSession('org_1', sessionToken)).data).toMatchObject({ contactId: 'con_req', tenantId: T1 })
    expect((await sessions(h).resolveSession('org_2', sessionToken)).error?.code).toBe('projects/customers-portal-session-required')
    expect((await sessions(h).resolveSession('org_1', '')).error?.code).toBe('projects/customers-portal-session-required')
    h.state.contactSessions[0]!.expiresAt = 5n
    expect((await sessions(h).resolveSession('org_1', sessionToken)).error?.code).toBe('projects/customers-portal-session-required')
    h.state.contactSessions[0]!.expiresAt = 4_000_000_000n
    await sessions(h).endSession('org_1', sessionToken)
    expect((await sessions(h).resolveSession('org_1', sessionToken)).error?.code).toBe('projects/customers-portal-session-required')
  })

  it('never exceeds the hourly login-link limit under concurrent requests', async () => {
    const h = createHarness()
    grant(h)
    const service = sessions(h)
    const results = await Promise.all(Array.from({ length: 12 }, () => service.issueLoginLink('org_1', target)))
    expect(results.filter((result) => result.error === null)).toHaveLength(LOGIN_LINK_MAX_PER_WINDOW)
    expect(results.filter((result) => result.error?.code === 'projects/customers-portal-link-rate-limited')).toHaveLength(
      12 - LOGIN_LINK_MAX_PER_WINDOW
    )
    expect(h.state.contactLoginTokens).toHaveLength(LOGIN_LINK_MAX_PER_WINDOW)
  })
})
