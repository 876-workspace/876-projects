import { beforeEach, describe, expect, it, vi } from 'vitest'

import { create876AdminClient } from './client.js'

import { failingCredential, testCredential } from '../test-credential.js'

const fetchMock = vi.fn<typeof fetch>()

function client() {
  return create876AdminClient({
    baseUrl: 'https://billing.example.test',
    credential: testCredential().credential,
    fetch: fetchMock,
  })
}

function job(overrides: Record<string, unknown> = {}) {
  return {
    object: 'billing-job',
    id: 'bjob_1',
    tenantId: 'ten_1',
    type: 'invoice.send',
    payloadVersion: 1,
    resourceType: 'invoice',
    resourceId: 'inv_1',
    payload: {
      version: 1,
      invoiceId: 'inv_1',
      revision: 1,
      source: 'schedule',
    },
    runAt: 1_790_102_220,
    priority: 100,
    status: 'parked',
    dedupeKey: 'invoice-send:inv_1:1',
    attemptCount: 8,
    maxAttempts: 8,
    leaseOwner: null,
    leaseExpiresAt: null,
    queuedAt: null,
    startedAt: null,
    completedAt: null,
    cancelledAt: null,
    lastErrorCode: 'communications/provider-rejected',
    lastError: 'Provider rejected the message.',
    createdAt: 1_790_000_000,
    updatedAt: 1_790_102_300,
    ...overrides,
  }
}

function calledUrl() {
  return String(fetchMock.mock.calls[0]?.[0])
}

function calledInit() {
  return fetchMock.mock.calls[0]?.[1]
}

beforeEach(() => {
  vi.clearAllMocks()
})

describe('billingJobs operator resource', () => {
  it('forwards endingBefore as a query parameter', async () => {
    fetchMock.mockResolvedValue(
      Response.json({
        data: {
          object: 'list',
          data: [],
          hasMore: false,
          totalCount: null,
          url: '/api/v1/admin/billing/jobs',
        },
        error: null,
      })
    )
    await client().billingJobs.list({ endingBefore: 'bjob_5', limit: 10 })
    const url = new URL(calledUrl())
    expect(url.searchParams.get('endingBefore')).toBe('bjob_5')
    expect(url.searchParams.get('limit')).toBe('10')
  })

  it('does not send a cursor for the first page', async () => {
    fetchMock.mockResolvedValue(
      Response.json({
        data: {
          object: 'list',
          data: [],
          hasMore: false,
          totalCount: null,
          url: '/api/v1/admin/billing/jobs',
        },
        error: null,
      })
    )
    await client().billingJobs.list()
    const url = new URL(calledUrl())
    expect(url.searchParams.has('endingBefore')).toBe(false)
    expect(url.searchParams.has('startingAfter')).toBe(false)
  })

  it('lists jobs with the status filter and cursor as query params', async () => {
    fetchMock.mockResolvedValue(
      Response.json({
        data: {
          object: 'list',
          data: [job()],
          hasMore: false,
          totalCount: null,
          url: '/v1/admin/billing/jobs',
        },
        error: null,
      })
    )

    const result = await client().billingJobs.list({
      status: 'parked',
      startingAfter: 'bjob_0',
      limit: 25,
    })

    expect(result.error).toBeNull()
    expect(result.data?.data).toEqual([job()])
    const url = new URL(calledUrl())
    expect(url.pathname).toBe('/api/v1/admin/billing/jobs')
    expect(url.searchParams.get('status')).toBe('parked')
    expect(url.searchParams.get('startingAfter')).toBe('bjob_0')
    expect(url.searchParams.get('limit')).toBe('25')
    expect(calledInit()?.method).toBe('GET')
  })

  it('retrieves one job with its attempts', async () => {
    const attempt = {
      object: 'billing-job-attempt',
      id: 'bjat_1',
      jobId: 'bjob_1',
      attempt: 1,
      workerId: '876-billing-worker',
      outcome: 'retry',
      errorCode: 'communications/provider-unavailable',
      errorMessage: null,
      startedAt: 1_790_102_220,
      completedAt: 1_790_102_221,
      createdAt: 1_790_102_220,
    }
    fetchMock.mockResolvedValue(
      Response.json({ data: { ...job(), attempts: [attempt] }, error: null })
    )

    const result = await client().billingJobs.retrieve('bjob/1')

    expect(result).toEqual({
      data: { ...job(), attempts: [attempt] },
      error: null,
    })
    expect(calledUrl()).toBe(
      'https://billing.example.test/api/v1/admin/billing/jobs/bjob%2F1'
    )
  })

  it.each([
    ['retry', {}],
    ['cancel', {}],
  ] as const)('posts %s with an empty body', async (action, body) => {
    fetchMock.mockResolvedValue(Response.json({ data: job(), error: null }))

    const result = await client().billingJobs[action]('bjob_1')

    expect(result).toEqual({ data: job(), error: null })
    expect(calledUrl()).toBe(
      `https://billing.example.test/api/v1/admin/billing/jobs/bjob_1/${action}`
    )
    expect(calledInit()?.method).toBe('POST')
    expect(calledInit()?.body).toBe(JSON.stringify(body))
  })

  it('reschedules with the new run time', async () => {
    fetchMock.mockResolvedValue(
      Response.json({
        data: job({ status: 'pending', runAt: 1_790_200_000 }),
        error: null,
      })
    )

    await client().billingJobs.reschedule('bjob_1', { runAt: 1_790_200_000 })

    expect(calledUrl()).toBe(
      'https://billing.example.test/api/v1/admin/billing/jobs/bjob_1/reschedule'
    )
    expect(calledInit()?.body).toBe(JSON.stringify({ runAt: 1_790_200_000 }))
  })

  it('runs reconciliation in the requested mode', async () => {
    const finding = { count: 0, sampleIds: [] }
    const report = {
      object: 'billing-reconciliation-report',
      mode: 'dry-run',
      checkedAt: 1_790_102_220,
      dueScheduledSendsWithoutJob: { count: 1, sampleIds: ['inv_1'] },
      expiredLeases: finding,
      latePendingJobs: finding,
      overdueRecurringProfiles: finding,
      overdueSubscriptions: finding,
      finalizedRecurringInvoicesWithoutSchedule: finding,
      staleOutboxEvents: finding,
      repaired: { sendJobs: 0, leases: 0 },
    }
    fetchMock.mockResolvedValue(Response.json({ data: report, error: null }))

    const result = await client().billingJobs.reconcile({ mode: 'dry-run' })

    expect(result).toEqual({ data: report, error: null })
    expect(calledUrl()).toBe(
      'https://billing.example.test/api/v1/admin/billing/reconcile'
    )
    expect(calledInit()?.body).toBe(JSON.stringify({ mode: 'dry-run' }))
  })

  it('returns the error envelope unchanged', async () => {
    fetchMock.mockResolvedValue(
      Response.json(
        {
          data: null,
          error: { code: 'billing/job-not-found', message: 'Not found.' },
        },
        { status: 404 }
      )
    )

    const result = await client().billingJobs.retrieve('bjob_missing')

    expect(result.data).toBeNull()
    expect(result.error?.code).toBe('billing/job-not-found')
  })

  it('does not call Billing when the service credential rejects', async () => {
    const unconfigured = create876AdminClient({
      baseUrl: 'https://billing.example.test',
      credential: failingCredential().credential,
      fetch: fetchMock,
    })

    const result = await unconfigured.billingJobs.list()

    expect(result.error?.code).toBe('billing/admin-not-configured')
    expect(fetchMock).not.toHaveBeenCalled()
  })
})
