import { describe, expect, it, vi } from 'vitest'

vi.mock('server-only', () => ({}))

import { proxy876BillingRequest } from './proxy.js'

describe('proxy876BillingRequest', () => {
  it('forwards only safe request headers with delegated identity', async () => {
    const fetchMock = vi.fn<typeof fetch>().mockResolvedValue(
      Response.json(
        { data: { object: 'invoice', id: 'inv_1' }, error: null },
        {
          headers: {
            'x-request-id': 'req_upstream',
            'set-cookie': 'secret=1',
          },
        }
      )
    )
    const request = new Request(
      'https://billing.example.test/api/v1/invoices?limit=25',
      {
        method: 'POST',
        headers: {
          authorization: 'Bearer browser-supplied-token',
          cookie: 'private=session',
          'content-type': 'application/json',
          'idempotency-key': 'idem_123',
        },
        body: JSON.stringify({ customerId: 'cust_1' }),
      }
    )

    const response = await proxy876BillingRequest(request, ['invoices'], {
      baseUrl: 'https://billing-api.example.test',
      accessToken: 'trusted-token',
      organizationId: 'org_123',
      requestId: 'req_frontend',
      fetch: fetchMock,
    })

    const [url, init] = fetchMock.mock.calls[0]!
    const headers = new Headers(init?.headers)
    expect(String(url)).toBe(
      'https://billing-api.example.test/api/v1/invoices?limit=25'
    )
    expect(headers.get('authorization')).toBe('Bearer trusted-token')
    expect(headers.get('x-billing-organization-id')).toBe('org_123')
    expect(headers.get('idempotency-key')).toBe('idem_123')
    expect(headers.has('cookie')).toBe(false)
    expect(response.headers.get('x-request-id')).toBe('req_upstream')
    expect(response.headers.has('set-cookie')).toBe(false)
  })

  it('returns the Billing envelope when the API is unavailable', async () => {
    const response = await proxy876BillingRequest(
      new Request('https://billing.example.test/api/v1/invoices'),
      ['invoices'],
      {
        accessToken: 'trusted-token',
        organizationId: 'org_123',
        fetch: vi.fn<typeof fetch>().mockRejectedValue(new Error('offline')),
      }
    )

    expect(response.status).toBe(503)
    await expect(response.json()).resolves.toEqual({
      data: null,
      error: {
        code: 'billing/unreachable',
        message: 'Could not reach the Billing service.',
      },
    })
  })

  it('rejects dot segments before resolving the upstream URL', async () => {
    const fetchMock = vi.fn<typeof fetch>()
    const response = await proxy876BillingRequest(
      new Request('https://billing.example.test/api/v1/invoices'),
      ['..', 'health'],
      {
        accessToken: 'trusted-token',
        organizationId: 'org_123',
        fetch: fetchMock,
      }
    )

    expect(response.status).toBe(400)
    expect(fetchMock).not.toHaveBeenCalled()
    await expect(response.json()).resolves.toEqual({
      data: null,
      error: {
        code: 'billing/invalid-path',
        message: 'The Billing request path is invalid.',
      },
    })
  })

  it('passes a PDF through with its download headers and bytes', async () => {
    const fetchMock = vi.fn<typeof fetch>().mockResolvedValue(
      new Response(new Uint8Array([37, 80, 68, 70]), {
        headers: {
          'content-type': 'application/pdf',
          'content-disposition': 'attachment; filename="INV-1.pdf"',
          'cache-control': 'private, no-store',
          etag: '"abc"',
          'set-cookie': 'secret=1',
        },
      })
    )

    const response = await proxy876BillingRequest(
      new Request('https://books.example.test/api/documents/invoice/inv_1/pdf'),
      ['documents', 'invoice', 'inv_1', 'pdf'],
      {
        baseUrl: 'https://billing-api.example.test',
        accessToken: 'trusted-token',
        organizationId: 'org_123',
        fetch: fetchMock,
      }
    )

    expect(response.headers.get('content-type')).toBe('application/pdf')
    expect(response.headers.get('content-disposition')).toBe(
      'attachment; filename="INV-1.pdf"'
    )
    expect(response.headers.get('cache-control')).toBe('no-store')
    expect(response.headers.get('etag')).toBe('"abc"')
    expect(response.headers.has('set-cookie')).toBe(false)
    expect(new Uint8Array(await response.arrayBuffer())).toEqual(
      new Uint8Array([37, 80, 68, 70])
    )
    expect(String(fetchMock.mock.calls[0]?.[0])).toBe(
      'https://billing-api.example.test/api/v1/documents/invoice/inv_1/pdf'
    )
  })
})
