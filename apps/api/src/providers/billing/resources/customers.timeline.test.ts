import { describe, expect, it, vi } from 'vitest'
import { create876Client } from '../client.js'

const list = (data: unknown[]) => ({
  data: {
    object: 'list',
    data,
    has_more: false,
    total_count: null,
    url: '/customers/cust_1/activity',
  },
  error: null,
})

describe('customer timelines', () => {
  it('requests customer activity with cursor and parses the entries', async () => {
    const fetchMock = vi.fn<typeof fetch>().mockResolvedValue(
      Response.json(
        list([
          {
            object: 'customer-activity',
            id: 'event_1',
            type: 'invoice-sent',
            occurredAt: 10,
            resource: { type: 'invoice', id: 'inv_1', number: 'INV-1' },
          },
        ])
      )
    )
    const client = create876Client({
      baseUrl: 'https://billing.example.test',
      fetch: fetchMock,
    })
    const result = await client.customers.activity.list('cust_1', {
      limit: 2,
      starting_after: 'event_0',
    })
    expect(result.data?.data[0]?.type).toBe('invoice-sent')
    expect(String(fetchMock.mock.calls[0]?.[0])).toContain(
      'starting_after=event_0'
    )
  })
  it('requests customer mails and parses safe metadata', async () => {
    const fetchMock = vi.fn<typeof fetch>().mockResolvedValue(
      Response.json(
        list([
          {
            object: 'customer-mail',
            id: 'delivery_1',
            subject: 'Invoice',
            recipients: [{ email: 'a@example.com' }],
            status: 'sent',
            sentAt: 10,
            resource: { type: 'invoice', id: 'inv_1', number: 'INV-1' },
          },
        ])
      )
    )
    const client = create876Client({
      baseUrl: 'https://billing.example.test',
      fetch: fetchMock,
    })
    const result = await client.customers.mails.list('cust_1')
    expect(result.data?.data[0]?.subject).toBe('Invoice')
    expect(String(fetchMock.mock.calls[0]?.[0])).toContain(
      '/customers/cust_1/mails'
    )
  })
})
