import { afterEach, describe, expect, it, vi } from 'vitest'
import { setProvidersForTest } from '../../../providers/index.js'
import {
  ESTIMATOR_GUIDANCE_CHECKSUM,
  ESTIMATOR_GUIDANCE_PROMPT,
  TRIAGE_GUIDANCE_CHECKSUM,
  TRIAGE_GUIDANCE_PROMPT,
} from '../ai-guidance.js'
import { createCustomersGuidanceSource } from '../guidance-source.js'
import { customersBilling, customersStorage } from '../provider-capabilities.js'

describe('Customers provider capability boundaries', () => {
  afterEach(() => {
    setProvidersForTest()
  })

  it('returns an empty billing client when local billing lacks Customers operations', () => {
    setProvidersForTest({
      billing: {
        createClient: () => ({ invoices: {} }),
      } as never,
    })
    expect(customersBilling.createClient()).toEqual({})
  })

  it('forwards Billing customers, billingProjects, invoices, and quotes when supported', async () => {
    const mockQuote = { object: 'quote' as const, id: 'qt_1', status: 'DRAFT' }
    const quotes = {
      list: vi.fn(async () => ({
        data: {
          object: 'list' as const,
          data: [mockQuote],
          has_more: false,
          total_count: 1,
          url: '/v1/organizations/org_1/quotes',
        },
        error: null,
      })),
      retrieve: vi.fn(async () => ({ data: mockQuote, error: null })),
      create: vi.fn(async () => ({ data: mockQuote, error: null })),
      send: vi.fn(async () => ({
        data: { ...mockQuote, status: 'SENT' },
        error: null,
      })),
    }
    const customers = { list: vi.fn(), retrieve: vi.fn() }
    const billingProjects = { retrieve: vi.fn(), create: vi.fn() }
    const invoices = { list: vi.fn() }

    setProvidersForTest({
      billing: {
        createClient: () => ({
          customers,
          billingProjects,
          invoices,
          quotes,
        }),
      } as never,
    })

    const client = customersBilling.createClient()
    expect(client.customers).toBe(customers)
    expect(client.billingProjects).toBe(billingProjects)
    expect(client.invoices).toBe(invoices)
    expect(client.quotes).toBeDefined()

    await client.quotes!.list('org_1', { billingProjectId: 'bprj_1' })
    await client.quotes!.retrieve('org_1', 'qt_1')
    await client.quotes!.create(
      'org_1',
      {
        customerId: 'cus_1',
        billingProjectId: 'bprj_1',
        lines: [{ description: 'Change order work', quantity: 1 }],
      },
      { idempotencyKey: 'idem_1' }
    )
    await client.quotes!.send('org_1', 'qt_1', { idempotencyKey: 'idem_2' })

    expect(quotes.list).toHaveBeenCalledWith('org_1', {
      billingProjectId: 'bprj_1',
    })
    expect(quotes.retrieve).toHaveBeenCalledWith('org_1', 'qt_1')
    expect(quotes.create).toHaveBeenCalledOnce()
    expect(quotes.send).toHaveBeenCalledWith('org_1', 'qt_1', {
      idempotencyKey: 'idem_2',
    })
  })

  it('returns undefined storage when provider lacks agreement verification and retention', () => {
    setProvidersForTest({
      storage: {
        createClient: () => ({
          files: { retrieve: vi.fn(), createReadUrl: vi.fn() },
          uploads: { create: vi.fn(), complete: vi.fn() },
        }),
      } as never,
    })
    expect(customersStorage()).toBeUndefined()
  })

  it('returns storage client when agreement verification and retention are supported', () => {
    const adapter = {
      files: {
        retrieve: vi.fn(),
        createReadUrl: vi.fn(),
        verifyAgreement: vi.fn(),
        retainAgreement: vi.fn(),
      },
      uploads: { create: vi.fn(), complete: vi.fn() },
      resourceLinks: { create: vi.fn(), list: vi.fn() },
    }
    setProvidersForTest({
      storage: {
        createClient: () => adapter,
      } as never,
    })
    expect(customersStorage()).toBe(adapter)
  })
})

describe('Customers built-in AI guidance source', () => {
  it('exposes triage and change-order estimator prompts with exact checksums', async () => {
    const source = createCustomersGuidanceSource()
    expect(source.id).toBe('customers-guidance')

    const entries = await source.entries({
      organizationId: 'org_1',
      channel: 'stable',
    })
    expect(entries.map((entry) => entry.artifact.slug).sort()).toEqual([
      'customers-change-order-estimator',
      'customers-client-request-triage',
    ])

    const triage = entries.find(
      (entry) => entry.artifact.slug === 'customers-client-request-triage'
    )
    const estimator = entries.find(
      (entry) => entry.artifact.slug === 'customers-change-order-estimator'
    )
    expect(triage?.revision.bodyMarkdown).toBe(TRIAGE_GUIDANCE_PROMPT)
    expect(triage?.revision.checksum).toBe(TRIAGE_GUIDANCE_CHECKSUM)
    expect(estimator?.revision.bodyMarkdown).toBe(ESTIMATOR_GUIDANCE_PROMPT)
    expect(estimator?.revision.checksum).toBe(ESTIMATOR_GUIDANCE_CHECKSUM)
  })
})
