import { describe, expect, it, vi } from 'vitest'

import { create876Client } from '../../client.js'
import { create876BillingIntegrationClient } from '../../integration/client.js'
import { financeReportRegistry } from '../../reports/registry.js'

import { testCredential } from '../../test-credential.js'

const baseUrl = 'https://billing.example.test'
function client(fetch: ReturnType<typeof vi.fn>) {
  return create876Client({
    baseUrl,
    fetch: fetch as unknown as typeof globalThis.fetch,
  })
}
function integration(fetch: ReturnType<typeof vi.fn>) {
  return create876BillingIntegrationClient({
    baseUrl,
    credential: testCredential().credential,
    fetch: fetch as unknown as typeof globalThis.fetch,
  })
}
function response(data: unknown) {
  return vi.fn().mockResolvedValue(Response.json({ data, error: null }))
}

const salesSummary = {
  object: 'sales-summary' as const,
  timezone: 'America/Jamaica',
  fiscalYearStartMonth: 1,
  from: 1_000,
  to: 2_000,
  groupBy: 'day' as const,
  currencies: [],
}

const savedCreate = {
  name: 'June review',
  baseReportKey: 'sales-by-customer',
  baseReportVersion: 1,
  config: { period: { key: 'this-month' as const } },
  visibility: 'private' as const,
}
const savedReport = {
  object: 'saved-report' as const,
  id: 'srpt_1',
  name: 'June review',
  description: null,
  baseReportKey: 'sales-by-customer',
  baseReportVersion: 1,
  config: { period: { key: 'this-month' as const } },
  visibility: 'private' as const,
  createdAt: 1_000,
  updatedAt: 1_000,
}
const systemPin = {
  object: 'report-pin' as const,
  refType: 'system' as const,
  ref: 'sales-by-customer',
  createdAt: 1_000,
}

describe('reporting resources', () => {
  const reportQuery = {
    period: { key: 'custom' as const, from: 1_000, to: 2_000 },
  }
  const reportResult = {
    object: 'report-result' as const,
    report: {
      key: 'sales-by-customer',
      version: 1,
      name: 'Sales by Customer',
      generatedAt: 2_000,
    },
    context: {
      timezone: 'America/Jamaica',
      period: { from: 1_000, to: 2_000, key: 'custom' as const },
      currencyMode: 'grouped' as const,
      filters: null,
      groupBy: [],
      sort: [{ field: 'net-sales', direction: 'desc' as const }],
    },
    columns: financeReportRegistry.get('sales-by-customer')!.columns,
    rows: [],
    hasMore: false,
  }

  it('retrieves the tenant report catalog', async () => {
    const catalog = {
      object: 'list' as const,
      data: financeReportRegistry.list(),
      hasMore: false as const,
      url: '/api/v1/reports/catalog',
      totalCount: 3,
    }
    const fetch = response(catalog)
    expect(await client(fetch).reports.catalog()).toEqual({
      data: catalog,
      error: null,
    })
    expect(fetch).toHaveBeenCalledWith(
      `${baseUrl}/api/v1/reports/catalog`,
      expect.objectContaining({ method: 'GET' })
    )
  })

  it('posts the exact query to the escaped tenant report path', async () => {
    const fetch = response(reportResult)
    expect(
      await client(fetch).reports.run('sales/by-customer', reportQuery)
    ).toEqual({ data: reportResult, error: null })
    expect(fetch).toHaveBeenCalledWith(
      `${baseUrl}/api/v1/reports/sales%2Fby-customer/run`,
      expect.objectContaining({
        method: 'POST',
        body: JSON.stringify(reportQuery),
      })
    )
  })

  it('rejects a malformed tenant report result', async () => {
    const result = await client(
      response({ ...reportResult, object: 'wrong' })
    ).reports.run('sales-by-customer', reportQuery)
    expect(result.data).toBeNull()
    expect(result.error?.code).toBe('billing/invalid-response')
  })

  it('uses organization-scoped catalog and run integration paths', async () => {
    const catalog = {
      object: 'list' as const,
      data: financeReportRegistry.list(),
      hasMore: false as const,
      url: '/api/v1/reports/catalog',
      totalCount: 3,
    }
    const catalogFetch = response(catalog)
    await integration(catalogFetch).reports.catalog('org/1')
    expect(catalogFetch).toHaveBeenCalledWith(
      `${baseUrl}/api/v1/integrations/organizations/org%2F1/reports/catalog`,
      expect.objectContaining({ method: 'GET' })
    )

    const runFetch = response(reportResult)
    await integration(runFetch).reports.run(
      'org/1',
      'sales/by-customer',
      reportQuery
    )
    expect(runFetch).toHaveBeenCalledWith(
      `${baseUrl}/api/v1/integrations/organizations/org%2F1/reports/sales%2Fby-customer/run`,
      expect.objectContaining({
        method: 'POST',
        body: JSON.stringify(reportQuery),
      })
    )
  })

  it('rejects a malformed integration catalog', async () => {
    const result = await integration(
      response({
        object: 'list',
        data: [],
        hasMore: true,
        url: '/x',
        totalCount: 0,
      })
    ).reports.catalog('org_1')
    expect(result.data).toBeNull()
    expect(result.error?.code).toBe('billing/invalid-response')
  })
  it('parses a sales summary response', async () =>
    expect(
      await client(response(salesSummary)).reports.salesSummary({
        from: 1_000,
        to: 2_000,
      })
    ).toEqual({ data: salesSummary, error: null }))

  it('sends report range filters to the sales summary path', async () => {
    const fetch = response(salesSummary)
    await client(fetch).reports.salesSummary({
      from: 1_000,
      to: 2_000,
      groupBy: 'month',
      customerId: 'cus_1',
    })
    expect(fetch).toHaveBeenCalledWith(
      `${baseUrl}/api/v1/reports/sales-summary?from=1000&to=2000&groupBy=month&customerId=cus_1`,
      expect.objectContaining({ method: 'GET' })
    )
  })

  it('parses a cash summary response', async () => {
    const cash = {
      object: 'cash-summary' as const,
      timezone: 'America/Jamaica',
      fiscalYearStartMonth: 1,
      from: 1_000,
      to: 2_000,
      groupBy: 'day' as const,
      currencies: [],
    }
    expect(
      await client(response(cash)).reports.cashSummary({
        from: 1_000,
        to: 2_000,
      })
    ).toEqual({ data: cash, error: null })
  })

  it('parses a receivables aging response', async () => {
    const aging = {
      object: 'receivables-aging' as const,
      timezone: 'America/Jamaica',
      asOf: 2_000,
      currencies: [],
    }
    expect(
      await client(response(aging)).reports.receivablesAging({ asOf: 2_000 })
    ).toEqual({ data: aging, error: null })
  })

  it('parses item, customer, and subscription summaries', async () => {
    const items = {
      object: 'item-sales' as const,
      timezone: 'America/Jamaica',
      from: 1_000,
      to: 2_000,
      limit: 25,
      items: [],
    }
    const customers = {
      object: 'customer-sales' as const,
      timezone: 'America/Jamaica',
      from: 1_000,
      to: 2_000,
      limit: 25,
      customers: [],
    }
    const subscriptions = {
      object: 'subscription-summary' as const,
      timezone: 'America/Jamaica',
      from: 1_000,
      to: 2_000,
      groupBy: 'month' as const,
      currencies: [],
    }
    expect(
      await client(response(items)).reports.itemSales({
        from: 1_000,
        to: 2_000,
      })
    ).toEqual({ data: items, error: null })
    expect(
      await client(response(customers)).reports.customerSales({
        from: 1_000,
        to: 2_000,
      })
    ).toEqual({ data: customers, error: null })
    expect(
      await client(response(subscriptions)).reports.subscriptionSummary({
        from: 1_000,
        to: 2_000,
      })
    ).toEqual({ data: subscriptions, error: null })
  })

  it('rejects a malformed sales summary response', async () =>
    expect(
      (
        await client(
          response({ object: 'invoice', id: 'inv_1' })
        ).reports.salesSummary({ from: 1_000, to: 2_000 })
      ).error?.code
    ).toBe('billing/invalid-response'))

  it('retrieves and updates report preferences', async () => {
    const preferences = {
      object: 'report_preferences' as const,
      timezone: 'America/Jamaica',
      fiscalYearStartMonth: 1,
    }
    expect(
      await client(response(preferences)).reportPreferences.retrieve()
    ).toEqual({ data: preferences, error: null })

    const fetch = response({ ...preferences, timezone: 'America/New_York' })
    await client(fetch).reportPreferences.update({
      timezone: 'America/New_York',
    })
    expect(fetch).toHaveBeenCalledWith(
      `${baseUrl}/api/v1/report-preferences`,
      expect.objectContaining({
        method: 'PATCH',
        body: JSON.stringify({ timezone: 'America/New_York' }),
      })
    )
  })

  it('retrieves one item sales summary with monthly buckets', async () => {
    const summary = {
      object: 'item-sales-summary' as const,
      timezone: 'America/Jamaica',
      from: 1_000,
      to: 2_000,
      itemId: 'item_1',
      rows: [],
      monthlyBuckets: [],
    }
    const fetch = response(summary)
    expect(await client(fetch).items.salesSummary('item_1')).toEqual({
      data: summary,
      error: null,
    })
    expect(fetch).toHaveBeenCalledWith(
      `${baseUrl}/api/v1/items/item_1/sales-summary`,
      expect.objectContaining({ method: 'GET' })
    )
  })

  it('serves integration reporting behind the organization path', async () => {
    const fetch = response(salesSummary)
    expect(
      await integration(fetch).reports.salesSummary('org_123', {
        from: 1_000,
        to: 2_000,
      })
    ).toEqual({ data: salesSummary, error: null })
    expect(fetch).toHaveBeenCalledWith(
      `${baseUrl}/api/v1/integrations/organizations/org_123/reports/sales-summary?from=1000&to=2000`,
      expect.objectContaining({ method: 'GET' })
    )
  })

  it('serves integration report preferences behind the organization path', async () => {
    const preferences = {
      object: 'report_preferences' as const,
      timezone: 'America/Jamaica',
      fiscalYearStartMonth: 4,
    }
    const fetch = response(preferences)
    expect(
      await integration(fetch).reportPreferences.retrieve('org_123')
    ).toEqual({ data: preferences, error: null })
    expect(fetch).toHaveBeenCalledWith(
      `${baseUrl}/api/v1/integrations/organizations/org_123/report-preferences`,
      expect.objectContaining({ method: 'GET' })
    )
  })

  it('lists tenant saved reports with the saved-report discriminator', async () => {
    const list = {
      object: 'list' as const,
      data: [savedReport],
      hasMore: false as const,
      url: '/api/v1/reports/saved',
      totalCount: 1,
    }
    const fetch = response(list)
    expect(await client(fetch).reports.savedReports.list()).toEqual({
      data: list,
      error: null,
    })
    expect(fetch).toHaveBeenCalledWith(
      `${baseUrl}/api/v1/reports/saved`,
      expect.objectContaining({ method: 'GET' })
    )
  })

  it('creates a tenant saved report with the exact create params', async () => {
    const fetch = response(savedReport)
    expect(
      await client(fetch).reports.savedReports.create(savedCreate)
    ).toEqual({ data: savedReport, error: null })
    expect(fetch).toHaveBeenCalledWith(
      `${baseUrl}/api/v1/reports/saved`,
      expect.objectContaining({
        method: 'POST',
        body: JSON.stringify(savedCreate),
      })
    )
  })

  it('retrieves, updates, and deletes one tenant saved report', async () => {
    const getFetch = response(savedReport)
    expect(
      await client(getFetch).reports.savedReports.retrieve('srpt/1')
    ).toEqual({ data: savedReport, error: null })
    expect(getFetch).toHaveBeenCalledWith(
      `${baseUrl}/api/v1/reports/saved/srpt%2F1`,
      expect.objectContaining({ method: 'GET' })
    )

    const patchFetch = response(savedReport)
    await client(patchFetch).reports.savedReports.update('srpt/1', {
      visibility: 'organization',
    })
    expect(patchFetch).toHaveBeenCalledWith(
      `${baseUrl}/api/v1/reports/saved/srpt%2F1`,
      expect.objectContaining({
        method: 'PATCH',
        body: JSON.stringify({ visibility: 'organization' }),
      })
    )

    const deleted = {
      object: 'saved-report' as const,
      id: 'srpt_1',
      deleted: true as const,
    }
    const deleteFetch = response(deleted)
    expect(
      await client(deleteFetch).reports.savedReports.delete('srpt/1')
    ).toEqual({ data: deleted, error: null })
    expect(deleteFetch).toHaveBeenCalledWith(
      `${baseUrl}/api/v1/reports/saved/srpt%2F1`,
      expect.objectContaining({ method: 'DELETE' })
    )
  })

  it('runs a tenant saved report with POST and no body', async () => {
    const fetch = response(reportResult)
    expect(
      await client(fetch).reports.savedReports.run('srpt/1')
    ).toEqual({ data: reportResult, error: null })
    expect(fetch).toHaveBeenCalledWith(
      `${baseUrl}/api/v1/reports/saved/srpt%2F1/run`,
      expect.objectContaining({ method: 'POST' })
    )
  })

  it('rejects a tenant saved report missing its discriminator', async () => {
    const result = await client(
      response({ ...savedReport, object: 'report' })
    ).reports.savedReports.retrieve('srpt_1')
    expect(result.data).toBeNull()
    expect(result.error?.code).toBe('billing/invalid-response')
  })

  it('lists, creates, and deletes tenant report pins', async () => {
    const list = {
      object: 'list' as const,
      data: [systemPin],
      hasMore: false as const,
      url: '/api/v1/reports/pins',
      totalCount: 1,
    }
    const listFetch = response(list)
    expect(await client(listFetch).reports.reportPins.list()).toEqual({
      data: list,
      error: null,
    })
    expect(listFetch).toHaveBeenCalledWith(
      `${baseUrl}/api/v1/reports/pins`,
      expect.objectContaining({ method: 'GET' })
    )

    const createFetch = response(systemPin)
    expect(
      await client(createFetch).reports.reportPins.create({
        refType: 'system',
        ref: 'sales-by-customer',
      })
    ).toEqual({ data: systemPin, error: null })
    expect(createFetch).toHaveBeenCalledWith(
      `${baseUrl}/api/v1/reports/pins`,
      expect.objectContaining({
        method: 'POST',
        body: JSON.stringify({ refType: 'system', ref: 'sales-by-customer' }),
      })
    )

    const deleted = {
      object: 'report-pin' as const,
      refType: 'system' as const,
      ref: 'sales-by-customer',
      deleted: true as const,
    }
    const deleteFetch = response(deleted)
    expect(
      await client(deleteFetch).reports.reportPins.delete({
        refType: 'system',
        ref: 'sales-by-customer',
      })
    ).toEqual({ data: deleted, error: null })
    expect(deleteFetch).toHaveBeenCalledWith(
      `${baseUrl}/api/v1/reports/pins`,
      expect.objectContaining({
        method: 'DELETE',
        body: JSON.stringify({ refType: 'system', ref: 'sales-by-customer' }),
      })
    )
  })

  it('rejects a tenant pin missing its discriminator', async () => {
    const result = await client(
      response({ ...systemPin, object: 'pin' })
    ).reports.reportPins.list()
    expect(result.data).toBeNull()
    expect(result.error?.code).toBe('billing/invalid-response')
  })

  it('serves integration saved reports behind the organization path', async () => {
    const listFetch = response({
      object: 'list' as const,
      data: [savedReport],
      hasMore: false as const,
      url: '/api/v1/reports/saved',
      totalCount: 1,
    })
    await integration(listFetch).reports.savedReports.list('org_1')
    expect(listFetch).toHaveBeenCalledWith(
      `${baseUrl}/api/v1/integrations/organizations/org_1/reports/saved`,
      expect.objectContaining({ method: 'GET' })
    )

    const createFetch = response(savedReport)
    await integration(createFetch).reports.savedReports.create(
      'org_1',
      savedCreate
    )
    expect(createFetch).toHaveBeenCalledWith(
      `${baseUrl}/api/v1/integrations/organizations/org_1/reports/saved`,
      expect.objectContaining({
        method: 'POST',
        body: JSON.stringify(savedCreate),
      })
    )

    const runFetch = response(reportResult)
    await integration(runFetch).reports.savedReports.run('org_1', 'srpt/1')
    expect(runFetch).toHaveBeenCalledWith(
      `${baseUrl}/api/v1/integrations/organizations/org_1/reports/saved/srpt%2F1/run`,
      expect.objectContaining({ method: 'POST' })
    )

    const deleteFetch = response({
      object: 'saved-report' as const,
      id: 'srpt_1',
      deleted: true as const,
    })
    await integration(deleteFetch).reports.savedReports.delete(
      'org_1',
      'srpt/1'
    )
    expect(deleteFetch).toHaveBeenCalledWith(
      `${baseUrl}/api/v1/integrations/organizations/org_1/reports/saved/srpt%2F1`,
      expect.objectContaining({ method: 'DELETE' })
    )
  })

  it('serves integration report pins behind the organization path', async () => {
    const listFetch = response({
      object: 'list' as const,
      data: [systemPin],
      hasMore: false as const,
      url: '/api/v1/reports/pins',
      totalCount: 1,
    })
    await integration(listFetch).reports.reportPins.list('org_1')
    expect(listFetch).toHaveBeenCalledWith(
      `${baseUrl}/api/v1/integrations/organizations/org_1/reports/pins`,
      expect.objectContaining({ method: 'GET' })
    )

    const deleteFetch = response({
      object: 'report-pin' as const,
      refType: 'saved' as const,
      ref: 'srpt_1',
      deleted: true as const,
    })
    await integration(deleteFetch).reports.reportPins.delete('org_1', {
      refType: 'saved',
      ref: 'srpt_1',
    })
    expect(deleteFetch).toHaveBeenCalledWith(
      `${baseUrl}/api/v1/integrations/organizations/org_1/reports/pins`,
      expect.objectContaining({
        method: 'DELETE',
        body: JSON.stringify({ refType: 'saved', ref: 'srpt_1' }),
      })
    )
  })

  it('serves integration item sales summaries behind the organization path', async () => {
    const summary = {
      object: 'item-sales-summary' as const,
      timezone: 'America/Jamaica',
      from: 1_000,
      to: 2_000,
      itemId: 'item_1',
      rows: [],
      monthlyBuckets: [],
    }
    const fetch = response(summary)
    expect(
      await integration(fetch).items.salesSummary('org_123', 'item_1')
    ).toEqual({ data: summary, error: null })
    expect(fetch).toHaveBeenCalledWith(
      `${baseUrl}/api/v1/integrations/organizations/org_123/items/item_1/sales-summary`,
      expect.objectContaining({ method: 'GET' })
    )
  })
})
