import { describe, expect, it } from 'vitest'

import { createApprovalsService } from '../approvals.service.js'
import { createContactSessionService } from '../contact-session.service.js'
// Phase 07 addition: portal changelog
import { createHarness, T1, table, withServer, type Harness, type Row } from './contact-harness.js'

type Call = Parameters<Parameters<typeof withServer>[1]>[0]

async function signIn(h: Harness, contactId: string, capabilities: string[], over: { billingCustomerId?: string; scopeId?: string; scopeType?: string } = {}) {
  const customer = over.billingCustomerId ?? 'cus_1'
  h.state.contactAccess.push({
    id: `cax_${h.state.contactAccess.length + 1}`, tenantId: T1, contactId, billingCustomerId: customer,
    scopeType: over.scopeType ?? 'engagement', scopeId: over.scopeId ?? 'eng_1', capabilities,
    expiresAt: null, revokedAt: null, invitedByUserId: 'user_ops', createdAt: 1n, updatedAt: 1n,
  })
  const sessions = createContactSessionService({ billing: h.billing, prisma: h.db as never, mailer: h.mailer })
  await sessions.issueLoginLink('org_1', { contactId, billingCustomerId: customer })
  const link = h.sent.at(-1)!.token
  const verified = await sessions.verifyLoginLink('org_1', link)
  return { 'x-service': 'ok', 'x-contact-session': verified.data!.sessionToken }
}

async function requestApproval(h: Harness, subjectType: string, subjectId: string, approverContactId?: string) {
  const created = await createApprovalsService({ prisma: h.db as never }).createApproval(
    'org_1',
    { subjectType: subjectType as never, subjectId, kind: 'client', ...(approverContactId ? { approverContactId } : {}) },
    { userId: 'user_ops' }
  )
  expect(created.error).toBeNull()
  return created.data!
}

const base = '/portal/org_1'
const get = (call: Call, path: string, headers: Record<string, string>) => call(`${base}${path}`, { headers })

describe('contact portal access', () => {
  it('requires the host credential and a live contact session', async () => {
    const h = createHarness()
    const headers = await signIn(h, 'con_req', ['view'])
    await withServer(h, async (call) => {
      expect((await call(`${base}/me`, { headers: { 'x-contact-session': headers['x-contact-session']! } })).status).toBe(401)
      expect((await call(`${base}/me`, { headers: { 'x-service': 'ok' } })).body.error?.code).toBe('projects/customers-portal-session-required')
      expect((await call(`${base}/me`, { headers: { 'x-service': 'ok', 'x-contact-session': 'forged' } })).status).toBe(401)
      expect((await get(call, '/me', headers)).status).toBe(200)
      // A session from one tenant is worthless in another.
      expect((await call('/portal/org_2/me', { headers })).status).toBe(401)
    })
  })

  it('read-only contacts see the engagement but cannot request, review, approve or see invoices', async () => {
    const h = createHarness()
    const headers = await signIn(h, 'con_req', ['view'])
    await requestApproval(h, 'scope_baseline', 'sbl_1')
    await withServer(h, async (call) => {
      const engagement = await get(call, '/engagements/eng_1', headers)
      expect(engagement.body.data).toMatchObject({ id: 'eng_1', name: 'Website', capabilities: ['view'] })
      expect((await get(call, '/engagements/eng_1/baseline', headers)).status).toBe(200)
      expect((await get(call, '/engagements/eng_1/deliverables', headers)).status).toBe(200)
      expect((await get(call, '/engagements/eng_1/documents', headers)).status).toBe(200)
      expect((await get(call, '/engagements/eng_1/requests', headers)).body.error?.code).toBe('projects/customers-portal-forbidden')
      expect((await call(`${base}/engagements/eng_1/requests`, { headers, body: { subject: 's', body: 'b' } })).status).toBe(403)
      expect((await get(call, '/engagements/eng_1/invoices', headers)).status).toBe(403)
      const baseline = (await get(call, '/engagements/eng_1/baseline', headers)).body.data
      expect(baseline.pendingApproval).toMatchObject({ canDecide: false, requiredCapabilities: ['approve_scope'] })
      const decide = await call(`${base}/approvals/${baseline.pendingApproval.id}/decide`, { headers, body: { decision: 'approved', subjectHash: baseline.pendingApproval.subjectHash } })
      expect(decide.status).toBe(403)
      expect(h.state.approvals[0]).toMatchObject({ decision: 'pending' })
    })
  })

  it('requesters submit a ClientRequest and see only their own', async () => {
    const h = createHarness()
    const headers = await signIn(h, 'con_req', ['view', 'request'])
    await withServer(h, async (call) => {
      const created = await call(`${base}/engagements/eng_1/requests`, { headers, body: { subject: 'Fix header', body: 'It is broken', classification: 'defect' } })
      expect(created.status).toBe(201)
      expect(created.body.data).toMatchObject({ subject: 'Fix header', status: 'received', classification: 'defect' })
      expect(h.state.clientRequests.find((row) => row.subject === 'Fix header')).toMatchObject({ billingCustomerId: 'cus_1', requesterContactId: 'con_req', engagementId: 'eng_1', disposition: 'pending', crmRequestId: null })
      const listed = await get(call, '/engagements/eng_1/requests', headers)
      expect(listed.body.data.map((item: { subject: string }) => item.subject)).toEqual(['Fix header'])
      expect(listed.raw).not.toContain('aiAssessment')
      expect(listed.raw).not.toContain('Not mine')
      // Disposition cannot be supplied from the portal (D08).
      expect((await call(`${base}/engagements/eng_1/requests`, { headers, body: { subject: 'a', body: 'b', disposition: 'in_scope' } })).status).toBe(400)
      expect((await call(`${base}/engagements/eng_1/requests`, { headers, body: { subject: '', body: 'b' } })).status).toBe(400)
    })
  })

  it('approvers decide scope with a matching hash; spend needs approve_spend', async () => {
    const h = createHarness()
    const headers = await signIn(h, 'con_admin', ['view', 'approve_scope'])
    const baselineApproval = await requestApproval(h, 'scope_baseline', 'sbl_1')
    const orderApproval = await requestApproval(h, 'change_order', 'cho_sent')
    const priced = await requestApproval(h, 'change_order', 'cho_priced')
    await withServer(h, async (call) => {
      const wrongHash = await call(`${base}/approvals/${baselineApproval.id}/decide`, { headers, body: { decision: 'approved', subjectHash: 'stale' } })
      expect(wrongHash.body.error?.code).toBe('projects/customers-approval-hash-mismatch')
      expect(h.state.approvals[0]).toMatchObject({ decision: 'pending' })
      const decided = await call(`${base}/approvals/${baselineApproval.id}/decide`, { headers, body: { decision: 'approved', subjectHash: baselineApproval.subjectHash } })
      expect(decided.status).toBe(200)
      expect(h.state.approvals[0]).toMatchObject({ decision: 'approved', method: 'portal', kind: 'client', approverContactId: 'con_admin', approverUserId: null })
      expect(h.state.scopeBaselines[0]!.approvalId).toBe(baselineApproval.id)
      expect((await call(`${base}/approvals/${baselineApproval.id}/decide`, { headers, body: { decision: 'rejected', subjectHash: baselineApproval.subjectHash } })).body.error?.code).toBe('projects/customers-approval-already-decided')

      const declined = await call(`${base}/approvals/${orderApproval.id}/decide`, { headers, body: { decision: 'rejected', subjectHash: orderApproval.subjectHash } })
      expect(declined.status).toBe(200)
      expect(h.state.changeOrders.find((row) => row.id === 'cho_sent')).toMatchObject({ status: 'declined' })

      const spend = await call(`${base}/approvals/${priced.id}/decide`, { headers, body: { decision: 'approved', subjectHash: priced.subjectHash } })
      expect(spend.status).toBe(403)
      expect(spend.body.error?.code).toBe('projects/customers-portal-forbidden')
      expect(h.state.changeOrders.find((row) => row.id === 'cho_priced')).toMatchObject({ status: 'sent' })
    })
    const spender = await signIn(h, 'con_fin', ['view', 'approve_scope', 'approve_spend'])
    await withServer(h, async (call) => {
      expect((await call(`${base}/approvals/${priced.id}/decide`, { headers: spender, body: { decision: 'approved', subjectHash: priced.subjectHash } })).status).toBe(200)
      expect(h.state.changeOrders.find((row) => row.id === 'cho_priced')).toMatchObject({ status: 'approved' })
    })
  })

  it('reviewers accept or reject deliverables; scope approvers cannot', async () => {
    const h = createHarness()
    const approver = await signIn(h, 'con_admin', ['view', 'approve_scope'])
    const reviewer = await signIn(h, 'con_req', ['view', 'review'])
    const approval = await requestApproval(h, 'deliverable', 'dlv_1')
    await withServer(h, async (call) => {
      expect((await call(`${base}/approvals/${approval.id}/decide`, { headers: approver, body: { decision: 'approved', subjectHash: approval.subjectHash } })).status).toBe(403)
      expect((await call(`${base}/approvals/${approval.id}/decide`, { headers: reviewer, body: { decision: 'conditional', exceptions: 'x', subjectHash: approval.subjectHash } })).status).toBe(422)
      const accepted = await call(`${base}/approvals/${approval.id}/decide`, { headers: reviewer, body: { decision: 'approved', subjectHash: approval.subjectHash } })
      expect(accepted.status).toBe(200)
      expect(h.state.deliverables[0]).toMatchObject({ status: 'accepted', acceptanceApprovalId: approval.id })
    })
  })

  it('finance-only contacts see invoices of their own customer, never drafts or pending approval ones', async () => {
    const h = createHarness()
    const headers = await signIn(h, 'con_fin', ['view_invoices'])
    await withServer(h, async (call) => {
      const invoices = await get(call, '/engagements/eng_1/invoices', headers)
      expect(invoices.body.data.map((item: { id: string }) => item.id)).toEqual(['inv_1'])
      expect(invoices.body.data[0]).toMatchObject({ totalAmount: '100.00', amountDue: '100.00' })
      for (const path of ['', '/baseline', '/change-orders', '/deliverables', '/documents', '/requests'])
        expect((await get(call, `/engagements/eng_1${path}`, headers)).status).toBe(403)
      expect((await get(call, '/me', headers)).body.data.engagements).toMatchObject([{ id: 'eng_1', capabilities: ['view_invoices'] }])
    })
  })

  it('fails immediately once access is revoked or expires', async () => {
    const h = createHarness()
    const headers = await signIn(h, 'con_req', ['view'])
    await withServer(h, async (call) => {
      expect((await get(call, '/engagements/eng_1', headers)).status).toBe(200)
      h.state.contactAccess[0]!.expiresAt = 5n
      expect((await get(call, '/engagements/eng_1', headers)).body.error?.code).toBe('projects/customers-engagement-not-found')
      expect((await get(call, '/me', headers)).body.data.engagements).toEqual([])
      h.state.contactAccess[0]!.expiresAt = null
      expect((await get(call, '/engagements/eng_1', headers)).status).toBe(200)
      h.state.contactAccess[0]!.revokedAt = 9n
      expect((await get(call, '/engagements/eng_1', headers)).status).toBe(404)
    })
  })

  it('never shows another customer, other contacts requests, internal data or draft work', async () => {
    const h = createHarness()
    const headers = await signIn(h, 'con_req', ['view', 'request', 'review', 'approve_scope', 'view_invoices'])
    await requestApproval(h, 'change_order', 'cho_sent')
    await withServer(h, async (call) => {
      expect((await get(call, '/engagements/eng_2', headers)).status).toBe(404)
      expect((await get(call, '/engagements/eng_2/documents', headers)).status).toBe(404)
      expect((await get(call, '/engagements/missing', headers)).status).toBe(404)
      const seen: string[] = []
      for (const path of ['', '/baseline', '/change-orders', '/deliverables', '/requests', '/documents', '/invoices'])
        seen.push((await get(call, `/engagements/eng_1${path}`, headers)).raw)
      const all = seen.join('\n')
      for (const secret of ['INTERNAL COVERAGE', 'user_owner', 'DRAFT SECRET', 'INTERNAL QUESTION', 'effortEstimate', 'aiAssessment', 'file_secret', 'vault://', 'Internal notes', 'Other client', 'inv_other', 'inv_draft', 'inv_pending', 'quo_secret', 'iss_internal', 'Not mine'])
        expect(all, secret).not.toContain(secret)
      expect(all).toContain('Project brief')
      expect(all).toContain('Add blog')
    })
  })

  it('isolates contacts of another customer even with matching capabilities', async () => {
    const h = createHarness()
    const headers = await signIn(h, 'con_other', ['view', 'request', 'view_invoices'], { billingCustomerId: 'cus_2', scopeId: 'eng_2' })
    await withServer(h, async (call) => {
      expect((await get(call, '/engagements/eng_1', headers)).status).toBe(404)
      expect((await get(call, '/engagements/eng_2', headers)).status).toBe(200)
      const invoices = await get(call, '/engagements/eng_2/invoices', headers)
      expect(invoices.body.data.map((item: { id: string }) => item.id)).toEqual(['inv_other'])
    })
    // A grant row that names the wrong customer for the engagement confers nothing.
    h.state.contactAccess[0]!.billingCustomerId = 'cus_1'
    await withServer(h, async (call) => {
      expect((await get(call, '/engagements/eng_2', headers)).status).toBe(404)
    })
  })

  it('never lets agents or internal callers record a client approval (D08)', async () => {
    const h = createHarness()
    const headers = await signIn(h, 'con_admin', ['view', 'approve_scope'])
    const approval = await requestApproval(h, 'scope_baseline', 'sbl_1')
    await withServer(h, async (call) => {
      const agent = await call(`${base}/approvals/${approval.id}/decide`, { headers: { ...headers, 'x-agent': '1' }, body: { decision: 'approved', subjectHash: approval.subjectHash } })
      expect(agent.status).toBe(403)
      const agentHeader = await call(`${base}/approvals/${approval.id}/decide`, { headers: { ...headers, 'x-issue-actor-type': 'agent' }, body: { decision: 'approved', subjectHash: approval.subjectHash } })
      expect(agentHeader.status).toBe(403)
      // Internal route: an operator cannot record a portal approval either.
      const internal = await call(`/internal/org_1/approvals/${approval.id}/decide`, { headers: { 'x-internal-user': 'user_ops', 'x-service': 'ok' }, body: { decision: 'approved', method: 'portal', approverContactId: 'con_admin' } })
      expect(internal.status).toBe(403)
      expect(h.state.approvals[0]).toMatchObject({ decision: 'pending' })
    })
  })

  it('only the named contact can decide a contact-addressed approval', async () => {
    const h = createHarness()
    const other = await signIn(h, 'con_req', ['view', 'approve_scope'])
    const named = await signIn(h, 'con_admin', ['view', 'approve_scope'])
    const approval = await requestApproval(h, 'scope_baseline', 'sbl_1', 'con_admin')
    await withServer(h, async (call) => {
      expect((await call(`${base}/approvals/${approval.id}/decide`, { headers: other, body: { decision: 'approved', subjectHash: approval.subjectHash } })).status).toBe(404)
      expect((await call(`${base}/approvals/${approval.id}/decide`, { headers: named, body: { decision: 'approved', subjectHash: approval.subjectHash } })).status).toBe(200)
    })
  })

  // Phase 07 addition: portal changelog
  it('serves engagement changelog to view contacts with client-safe filtering and enforces portal gates', async () => {
    const h = createHarness()
    const goals: Row[] = [
      { id: 'gol_pub', tenantId: T1, projectId: 'prj_1', key: 'PUB', name: 'Public Launch', summary: null, description: 'Internal desc', status: 'completed', targetDate: null, completedAt: 100n, clientVisible: true, deletedAt: null },
      { id: 'gol_priv', tenantId: T1, projectId: 'prj_1', key: 'PRIV', name: 'Internal Architecture Secret', summary: null, description: null, status: 'completed', targetDate: null, completedAt: 100n, clientVisible: false, deletedAt: null },
    ]
    const releases: Row[] = [
      { id: 'rel_1', tenantId: T1, projectId: 'prj_1', name: 'v1.0', description: 'Initial release', status: 'released', startDate: null, releaseDate: 150n, releasedAt: 155n },
    ]
    Object.assign(h.db as unknown as Record<string, unknown>, {
      goal: table(goals),
      release: table(releases),
    })
    h.state.issues.push(
      { id: 'iss_pub', tenantId: T1, projectId: 'prj_1', number: 1, identifier: 'WEB-1', title: 'Landing page', description: 'Internal spec', summary: null, status: 'done', typeKey: 'feature', workItemTypeId: null, goalId: 'gol_pub', releaseId: 'rel_1', archivedAt: null, deletedAt: null },
      { id: 'iss_arch', tenantId: T1, projectId: 'prj_1', number: 2, identifier: 'WEB-2', title: 'Archived secret task', description: null, summary: null, status: 'done', typeKey: 'task', workItemTypeId: null, goalId: 'gol_pub', releaseId: 'rel_1', archivedAt: 160n, deletedAt: null }
    )
    h.state.approvals.push({
      id: 'apr_dlv_acc', tenantId: T1, subjectType: 'deliverable', subjectId: 'dlv_accepted', subjectHash: 'h_acc', objectIdentity: null,
      kind: 'client', decision: 'approved', exceptions: null, approverUserId: null, approverContactId: 'con_req', method: 'portal',
      evidenceFileId: null, requestedByUserId: 'user_ops', requestedAt: 170n, decidedAt: 180n,
    })
    h.state.deliverables.push(
      { id: 'dlv_accepted', tenantId: T1, engagementId: 'eng_1', projectId: 'prj_1', goalId: 'gol_pub', releaseId: 'rel_1', name: 'Public Portal', description: 'Delivered portal', status: 'accepted', targetAt: null, acceptanceApprovalId: 'apr_dlv_acc', previewUrl: 'https://preview.example/v1', createdAt: 10n, updatedAt: 180n },
      { id: 'dlv_priv_goal', tenantId: T1, engagementId: 'eng_1', projectId: 'prj_1', goalId: 'gol_priv', releaseId: null, name: 'Core Cleanup', description: 'Accepted cleanup', status: 'accepted', targetAt: null, acceptanceApprovalId: null, previewUrl: null, createdAt: 11n, updatedAt: 175n },
      { id: 'dlv_other_eng', tenantId: T1, engagementId: 'eng_2', projectId: 'prj_1', goalId: null, releaseId: null, name: 'Other client item', description: 'Hidden', status: 'accepted', targetAt: null, acceptanceApprovalId: null, previewUrl: null, createdAt: 12n, updatedAt: 190n }
    )

    const viewHeaders = await signIn(h, 'con_req', ['view'])
    const invoiceOnlyHeaders = await signIn(h, 'con_fin', ['view_invoices'])

    await withServer(h, async (call) => {
      const okRes = await get(call, '/engagements/eng_1/changelog', viewHeaders)
      expect(okRes.status).toBe(200)
      expect(okRes.body.data).toMatchObject({
        object: 'projects.engagement-changelog',
        engagementId: 'eng_1',
        engagementKey: 'ENG-1',
        engagementName: 'Website',
        totalCount: 2,
      })
      expect(okRes.body.data.entries.map((entry: { deliverableId: string }) => entry.deliverableId)).toEqual([
        'dlv_accepted',
        'dlv_priv_goal',
      ])
      expect(okRes.body.data.entries[0]).toMatchObject({
        deliverableId: 'dlv_accepted',
        acceptedAt: 180,
        approvalDecision: 'approved',
        goal: { id: 'gol_pub', name: 'Public Launch' },
        release: { id: 'rel_1', name: 'v1.0', status: 'released', releasedAt: 155 },
        issues: [{ id: 'iss_pub', identifier: 'WEB-1', title: 'Landing page' }],
      })
      expect(okRes.body.data.entries[1]).toMatchObject({
        deliverableId: 'dlv_priv_goal',
        goal: null,
      })
      for (const secret of ['dlv_1', 'Internal Architecture Secret', 'WEB-2', 'Other client item', 'INTERNAL COVERAGE', 'vault://']) {
        expect(okRes.raw, secret).not.toContain(secret)
      }

      const forbiddenRes = await get(call, '/engagements/eng_1/changelog', invoiceOnlyHeaders)
      expect(forbiddenRes.status).toBe(403)
      expect(forbiddenRes.body.error?.code).toBe('projects/customers-portal-forbidden')

      const ungrantedRes = await get(call, '/engagements/eng_2/changelog', viewHeaders)
      expect(ungrantedRes.status).toBe(404)
      expect(ungrantedRes.body.error?.code).toBe('projects/customers-engagement-not-found')
    })
  })

  it('bounds and pages the change-order list', async () => {
    const h = createHarness()
    const headers = await signIn(h, 'con_req', ['view'])
    const template = h.state.changeOrders[0]!
    for (let n = 10; n < 70; n++) {
      h.state.changeOrders.push({ ...template, id: `cho_bulk_${n}`, number: n, status: 'sent' })
    }
    await withServer(h, async (call) => {
      const first = await get(call, '/engagements/eng_1/change-orders', headers)
      expect(first.status).toBe(200)
      expect(first.body.data).toHaveLength(50)
      const second = await get(call, '/engagements/eng_1/change-orders?limit=100&offset=50', headers)
      expect(second.body.data.length).toBeGreaterThan(0)
      expect(second.body.data.length).toBeLessThanOrEqual(100)
      const capped = await get(call, '/engagements/eng_1/change-orders?limit=100000', headers)
      expect(capped.body.data.length).toBeLessThanOrEqual(100)
    })
  })
})
