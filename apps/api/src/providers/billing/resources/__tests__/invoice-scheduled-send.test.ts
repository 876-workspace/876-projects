import { describe, expect, it, vi } from 'vitest'
import { create876Client } from '../../client.js'
import { create876BillingIntegrationClient } from '../../integration/client.js'

import { testCredential } from '../../test-credential.js'

const schedule = {
  object: 'invoice-send-schedule' as const,
  id: 'iss_1',
  tenantId: 'ten_1',
  invoiceId: 'inv_1',
  sendAt: 1_800_000_000,
  timezone: 'America/Jamaica',
  status: 'scheduled',
  revision: 1,
  createdBy: 'user_1',
  cancelledAt: null,
  createdAt: 1_700_000_000,
  updatedAt: 1_700_000_000,
}

function setup() {
  const fetch = vi
    .fn<typeof globalThis.fetch>()
    .mockResolvedValue(Response.json({ data: schedule, error: null }))
  return {
    fetch,
    session: create876Client({ baseUrl: 'https://billing.test', fetch }),
    integration: create876BillingIntegrationClient({
      baseUrl: 'https://billing.test',
      credential: testCredential().credential,
      fetch,
    }),
  }
}

describe('invoice scheduled send resources', () => {
  it('creates a tenant schedule with the idempotency header', async () => {
    const { fetch, session } = setup()
    expect(
      await session.invoices.scheduledSend.create(
        'inv_1',
        { sendAt: schedule.sendAt, timezone: schedule.timezone },
        { idempotencyKey: 'request-1' }
      )
    ).toEqual({ data: schedule, error: null })
    expect(fetch).toHaveBeenCalledWith(
      'https://billing.test/api/v1/invoices/inv_1/scheduled-send',
      expect.objectContaining({
        method: 'POST',
        body: JSON.stringify({
          sendAt: schedule.sendAt,
          timezone: schedule.timezone,
        }),
        headers: expect.objectContaining({ 'Idempotency-Key': 'request-1' }),
      })
    )
  })
  it('retrieves a tenant schedule', async () => {
    const { fetch, session } = setup()
    expect(await session.invoices.scheduledSend.retrieve('inv_1')).toEqual({
      data: schedule,
      error: null,
    })
    expect(fetch).toHaveBeenCalledWith(
      'https://billing.test/api/v1/invoices/inv_1/scheduled-send',
      expect.objectContaining({ method: 'GET' })
    )
  })
  it('cancels a tenant schedule', async () => {
    const { fetch, session } = setup()
    expect(await session.invoices.scheduledSend.delete('inv_1')).toEqual({
      data: schedule,
      error: null,
    })
    expect(fetch).toHaveBeenCalledWith(
      'https://billing.test/api/v1/invoices/inv_1/scheduled-send',
      expect.objectContaining({ method: 'DELETE' })
    )
  })
  it('creates an integration schedule at the organization path', async () => {
    const { fetch, integration } = setup()
    expect(
      await integration.invoices.scheduledSend.create(
        'org_1',
        'inv_1',
        { sendAt: schedule.sendAt, timezone: schedule.timezone },
        { idempotencyKey: 'request-2' }
      )
    ).toEqual({ data: schedule, error: null })
    expect(fetch).toHaveBeenCalledWith(
      'https://billing.test/api/v1/integrations/organizations/org_1/invoices/inv_1/scheduled-send',
      expect.objectContaining({
        method: 'POST',
        headers: expect.objectContaining({ 'Idempotency-Key': 'request-2' }),
      })
    )
  })
  it('retrieves an integration schedule', async () => {
    const { fetch, integration } = setup()
    expect(
      await integration.invoices.scheduledSend.retrieve('org_1', 'inv_1')
    ).toEqual({ data: schedule, error: null })
    expect(fetch).toHaveBeenCalledWith(
      'https://billing.test/api/v1/integrations/organizations/org_1/invoices/inv_1/scheduled-send',
      expect.objectContaining({ method: 'GET' })
    )
  })
  it('cancels an integration schedule', async () => {
    const { fetch, integration } = setup()
    expect(
      await integration.invoices.scheduledSend.delete('org_1', 'inv_1')
    ).toEqual({ data: schedule, error: null })
    expect(fetch).toHaveBeenCalledWith(
      'https://billing.test/api/v1/integrations/organizations/org_1/invoices/inv_1/scheduled-send',
      expect.objectContaining({ method: 'DELETE' })
    )
  })
})
