import { describe, expect, it, vi } from 'vitest'

import { createGenerationService } from '../catalog/generation.js'
import { seedCatalog, type CatalogSeedStore } from '../catalog/seed.js'
import { createCatalogService } from '../catalog/service.js'
import {
  createBaselinesDouble,
  createEngagements,
  createFakeBilling,
  createFakePrisma,
  createFakeSdk,
  fakePin,
  item,
} from './catalog-fixtures.js'

const SHA = 'a'.repeat(40)

async function setup(options: { engagements?: Parameters<typeof createEngagements>[0] } = {}) {
  const { prisma, tables } = createFakePrisma()
  const billing = createFakeBilling([
    item('itm_menu', '150000'),
    item('itm_res', '40000'),
    item('itm_pre', '60000'),
    item('itm_seat', '2500'),
    item('itm_off', '5000', { status: 'archived' }),
    item('itm_draft', '5000', { status: 'draft' }),
  ])
  const engagements = createEngagements(options.engagements)
  const catalog = createCatalogService({ prisma: () => prisma, billing: billing.billing, engagements })
  const baselines = createBaselinesDouble()
  const generation = createGenerationService({
    catalog,
    prisma: () => prisma,
    billing: billing.billing,
    engagements,
    baselines: baselines.double,
    resolvePin: async (path, commitSha) => fakePin(path, commitSha),
  })
  await seedCatalog(prisma as unknown as CatalogSeedStore, 'ten_a', { pinLibraryPath: () => ({ commitSha: SHA }) })
  await seedCatalog(prisma as unknown as CatalogSeedStore, 'ten_b')
  const view = await catalog.getCatalog('org_a')
  const restaurant = view.offerings.find((offering) => offering.name === 'Restaurant site')!
  const capability = (name: string) => restaurant.capabilities.find((entry) => entry.name === name)!
  return {
    prisma,
    tables,
    billing,
    catalog,
    generation,
    baselines,
    restaurant,
    menu: capability('Menu, venues and staff CMS'),
    reservations: capability('Reservations and check-in'),
    preorder: capability('Online pre-ordering'),
    events: capability('Private events inquiry'),
  }
}

describe('catalog seed', () => {
  it('shows a base capability and two priced add-ons for the restaurant site and an integration capability by data', async () => {
    const { restaurant, menu, reservations, preorder, catalog } = await setup()
    expect(menu.kind).toBe('base')
    expect(restaurant.baseCapabilityId).toBe(menu.id)
    expect(reservations.kind).toBe('addon')
    expect(preorder.kind).toBe('addon')
    expect(menu.requirements.length).toBeGreaterThan(3)
    const view = await catalog.getCatalog('org_a')
    const integration = view.sharedCapabilities.find((entry) => entry.kind === 'integration')!
    expect(integration.integrationTarget?.name).toBeTruthy()
    expect(JSON.stringify(view)).not.toMatch(/Console|\bGo\b/)
    expect(menu.starters.length).toBeGreaterThan(0)
  })

  it('is idempotent and keeps later edits', async () => {
    const { prisma, catalog, restaurant } = await setup()
    await catalog.updateOffering('org_a', restaurant.id, { name: 'Bistro site' })
    await seedCatalog(prisma as unknown as CatalogSeedStore, 'ten_a')
    expect((await catalog.listOfferings('org_a')).filter((entry) => entry.name === 'Bistro site')).toHaveLength(1)
    expect(await catalog.listOfferings('org_a')).toHaveLength(4)
  })
})

describe('tenant isolation', () => {
  it('never reads or writes another tenant catalog or selections', async () => {
    const { catalog, restaurant, menu, billing } = await setup()
    const other = (await catalog.listOfferings('org_b')).find((entry) => entry.name === 'Restaurant site')!
    expect(other.id).not.toBe(restaurant.id)
    await expect(catalog.getOffering('org_b', restaurant.id)).rejects.toMatchObject({ status: 404 })
    await expect(catalog.updateOffering('org_b', restaurant.id, { name: 'Hijacked' })).rejects.toMatchObject({ status: 404 })
    await expect(catalog.getCapability('org_b', menu.id)).rejects.toMatchObject({ status: 404 })
    await expect(
      catalog.addPriceLink('org_b', menu.id, { billingItemId: 'itm_menu', pricing: 'fixed', unitLabel: null })
    ).rejects.toMatchObject({ status: 404 })
    expect((await catalog.getOffering('org_a', restaurant.id)).name).toBe('Restaurant site')

    const selection = await catalog.createSelection('org_a', {
      engagementId: 'eng_1',
      offeringId: restaurant.id,
      capabilities: [{ capabilityId: menu.id, quantity: 1 }],
    })
    await expect(catalog.getSelection('org_b', selection.id)).rejects.toMatchObject({ status: 404 })
    expect(await catalog.listSelections('org_b', 'eng_1')).toEqual([])
    await expect(
      catalog.createSelection('org_b', { engagementId: 'eng_1', offeringId: restaurant.id, capabilities: [{ capabilityId: menu.id, quantity: 1 }] })
    ).rejects.toMatchObject({ status: 404 })
    expect(billing.quoteCalls).toHaveLength(0)
    await expect(catalog.getCatalog('org_unknown')).rejects.toMatchObject({ code: 'projects/tenant-not-found' })
  })
})

describe('price links and resolved prices', () => {
  it('validates the Billing item, then resolves amounts from Billing without storing them', async () => {
    const { catalog, menu, reservations, tables, billing } = await setup()
    await expect(
      catalog.addPriceLink('org_a', menu.id, { billingItemId: 'itm_missing', pricing: 'fixed', unitLabel: null })
    ).rejects.toMatchObject({ status: 400, param: 'billingItemId' })
    for (const billingItemId of ['itm_off', 'itm_draft']) {
      await expect(
        catalog.addPriceLink('org_a', menu.id, { billingItemId, pricing: 'fixed', unitLabel: null })
      ).rejects.toMatchObject({ status: 400, param: 'billingItemId' })
    }
    await catalog.addPriceLink('org_a', menu.id, { billingItemId: 'itm_menu', pricing: 'fixed', unitLabel: null })
    await expect(
      catalog.addPriceLink('org_a', menu.id, { billingItemId: 'itm_menu', pricing: 'fixed', unitLabel: null })
    ).rejects.toMatchObject({ status: 409 })
    await catalog.addPriceLink('org_a', reservations.id, { billingItemId: 'itm_seat', pricing: 'per_unit', unitLabel: 'table' })

    const priced = (await catalog.getCatalog('org_a')).offerings
      .flatMap((entry) => entry.capabilities)
      .filter((entry) => entry.prices.length > 0)
    expect(priced.flatMap((entry) => entry.prices.map((price) => price.unitAmount)).sort()).toEqual(['150000', '2500'])

    billing.setItem(item('itm_menu', '175000'))
    const again = (await catalog.getCatalog('org_a')).offerings.flatMap((entry) => entry.capabilities)
    expect(again.find((entry) => entry.id === menu.id)!.prices[0]!.unitAmount).toBe('175000')

    for (const rows of Object.values(tables)) {
      for (const row of rows.rows) {
        expect(Object.keys(row).filter((key) => /amount|currency|cost|total/i.test(key))).toEqual([])
        expect(Object.values(row).some((value) => value === '150000' || value === '175000')).toBe(false)
      }
    }
  })

  it('prices per-unit quantities and refuses quantities on fixed-price capabilities', async () => {
    const { catalog, menu, reservations, preorder, restaurant } = await setup()
    await catalog.addPriceLink('org_a', menu.id, { billingItemId: 'itm_menu', pricing: 'fixed', unitLabel: null })
    await catalog.addPriceLink('org_a', reservations.id, { billingItemId: 'itm_seat', pricing: 'per_unit', unitLabel: 'table' })
    await catalog.addPriceLink('org_a', preorder.id, { billingItemId: 'itm_pre', pricing: 'fixed', unitLabel: null })

    await expect(
      catalog.createSelection('org_a', {
        engagementId: 'eng_1',
        offeringId: restaurant.id,
        capabilities: [{ capabilityId: preorder.id, quantity: 3 }],
      })
    ).rejects.toMatchObject({ status: 400 })

    const selection = await catalog.createSelection('org_a', {
      engagementId: 'eng_1',
      offeringId: restaurant.id,
      capabilities: [{ capabilityId: reservations.id, quantity: 12 }],
    })
    // The base capability is always part of the selection.
    expect(selection.capabilities.map((entry) => entry.capabilityId)).toContain(menu.id)
    const preview = await catalog.previewSelection('org_a', selection.id)
    const tableLine = preview.lines.find((line) => line.capabilityId === reservations.id)!
    expect(tableLine).toMatchObject({ pricing: 'per_unit', unitLabel: 'table', quantity: 12, unitAmount: '2500', lineAmount: '30000' })
    expect(preview.totalsByCurrency).toEqual([{ currency: 'USD', amount: '180000' }])
  })

  it('rejects capabilities of another offering and retired offerings', async () => {
    const { catalog, restaurant, menu } = await setup()
    const store = (await catalog.listOfferings('org_a')).find((entry) => entry.name === 'E-commerce store')!
    const storeFull = await catalog.getOffering('org_a', store.id)
    await expect(
      catalog.createSelection('org_a', {
        engagementId: 'eng_1',
        offeringId: restaurant.id,
        capabilities: [{ capabilityId: storeFull.capabilities[1]!.id, quantity: 1 }],
      })
    ).rejects.toMatchObject({ status: 400 })
    await catalog.updateOffering('org_a', restaurant.id, { status: 'retired' })
    await expect(
      catalog.createSelection('org_a', { engagementId: 'eng_1', offeringId: restaurant.id, capabilities: [{ capabilityId: menu.id, quantity: 1 }] })
    ).rejects.toMatchObject({ status: 400 })
  })
})

describe('generation from a selection', () => {
  async function priced(options?: Parameters<typeof setup>[0]) {
    const ctx = await setup(options)
    await ctx.catalog.addPriceLink('org_a', ctx.menu.id, { billingItemId: 'itm_menu', pricing: 'fixed', unitLabel: null })
    await ctx.catalog.addPriceLink('org_a', ctx.reservations.id, { billingItemId: 'itm_res', pricing: 'fixed', unitLabel: null })
    await ctx.catalog.addPriceLink('org_a', ctx.preorder.id, { billingItemId: 'itm_pre', pricing: 'fixed', unitLabel: null })
    return ctx
  }

  it('links a newly generated project through the canonical engagements client', async () => {
    const ctx = await priced({ engagements: { eng_1: { billingProjectId: 'bpr_1' } } })
    const sdk = createFakeSdk()
    const linkProject = vi.fn(async () => ({ data: {}, error: null }))
    const selection = await ctx.catalog.createSelection('org_a', {
      engagementId: 'eng_1', offeringId: ctx.restaurant.id, capabilities: [],
    })

    const result = await ctx.generation.generate('org_a', selection.id, {
      ...sdk.clients, extensions: undefined, engagements: { linkProject },
    }, { projectName: 'Restaurant delivery' })

    expect(sdk.state.projects).toEqual([{ id: result.selection.projectId, name: 'Restaurant delivery' }])
    expect(linkProject).toHaveBeenCalledWith('org_a', 'eng_1', {
      projectId: result.selection.projectId, role: 'primary',
    })
  })

  it('checks project access before materializing a selection or returning a generated retry', async () => {
    const ctx = await priced()
    const sdk = createFakeSdk()
    const selection = await ctx.catalog.createSelection('org_a', {
      engagementId: 'eng_1', offeringId: ctx.restaurant.id, capabilities: [],
    })
    const denied = new Error('Project access denied')
    const authorize = vi.fn().mockRejectedValue(denied)

    await expect(ctx.generation.generate('org_a', selection.id, sdk.clients, {}, authorize)).rejects.toBe(denied)
    expect(authorize).toHaveBeenCalledWith('prj_1')
    expect(sdk.state.goals).toHaveLength(0)
    expect(ctx.billing.quoteCalls).toHaveLength(0)
    expect((await ctx.catalog.getSelection('org_a', selection.id)).status).toBe('selected')

    await ctx.generation.generate('org_a', selection.id, sdk.clients, {})
    authorize.mockClear()
    await expect(ctx.generation.generate('org_a', selection.id, sdk.clients, {}, authorize)).rejects.toBe(denied)
    expect(authorize).toHaveBeenCalledWith('prj_1')
    expect(ctx.billing.quoteCalls).toHaveLength(1)
  })

  it('creates requirements, a baseline draft and a quote draft whose lines equal the price links', async () => {
    const ctx = await priced()
    const sdk = createFakeSdk()
    const selection = await ctx.catalog.createSelection('org_a', {
      engagementId: 'eng_1',
      offeringId: ctx.restaurant.id,
      capabilities: [{ capabilityId: ctx.reservations.id, quantity: 1 }],
    })
    const result = await ctx.generation.generate('org_a', selection.id, sdk.clients, {})
    expect(result.mode).toBe('initial')
    expect(result.selection.status).toBe('generated')

    const expectedIssues = ctx.menu.requirements.length + ctx.reservations.requirements.length
    expect(sdk.state.issues).toHaveLength(expectedIssues)
    expect(sdk.state.goals).toHaveLength(2)
    expect(sdk.state.criteria.length).toBeGreaterThan(expectedIssues)
    expect(sdk.state.issues.every((issue) => issue.projectId === 'prj_1')).toBe(true)

    expect(ctx.billing.quoteCalls).toHaveLength(1)
    const quote = ctx.billing.quoteCalls[0]!
    expect(quote.params.billingProjectId).toBe('bpr_1')
    expect(quote.params.customerId).toBe('cus_1')
    expect((quote.params.lines as Array<{ itemId: string; quantity: number }>).map((line) => line.itemId).sort()).toEqual(['itm_menu', 'itm_res'])
    expect(quote.idempotencyKey).toBe(`delivery-catalog-quote:${selection.id}`)

    expect(ctx.baselines.baselines).toHaveLength(1)
    const baselineInput = ctx.baselines.baselines[0]!.input as { requirements: unknown[]; deliverables: unknown[]; quoteId: string }
    expect(baselineInput.requirements).toHaveLength(expectedIssues)
    expect(baselineInput.deliverables).toHaveLength(2)
    expect(baselineInput.quoteId).toBe('quo_1')

    // SHAs and the catalog rows used are recorded on the selection.
    expect(result.selection.starters.length).toBeGreaterThan(0)
    expect(result.selection.starters.every((starter) => starter.commitSha === SHA)).toBe(true)
    expect(result.selection.catalogRows).toMatchObject({ offeringId: ctx.restaurant.id })
    expect(result.selection.catalogRows.capabilityIds).toEqual(expect.arrayContaining([ctx.menu.id, ctx.reservations.id]))
    expect(result.selection.catalogRows.priceLinkIds).toHaveLength(2)
    expect(result.selection.baselineId).toBe('sbl_1')
    expect(result.selection.quoteId).toBe('quo_1')
    expect(sdk.state.pins.length).toBeGreaterThan(0)
    expect(sdk.state.pins[0]!.url).toContain(`/${SHA}/`)

    for (const rows of Object.values(ctx.tables)) {
      for (const row of rows.rows) {
        expect(JSON.stringify(row, (_key, value) => (typeof value === 'bigint' ? value.toString() : value))).not.toMatch(/150000|40000|60000/)
      }
    }
  })

  it('is idempotent and resumes from a checkpoint without duplicating work', async () => {
    const ctx = await priced()
    const sdk = createFakeSdk()
    const selection = await ctx.catalog.createSelection('org_a', {
      engagementId: 'eng_1',
      offeringId: ctx.restaurant.id,
      capabilities: [{ capabilityId: ctx.reservations.id, quantity: 1 }],
    })
    sdk.state.failNextPin = true
    await expect(ctx.generation.generate('org_a', selection.id, sdk.clients, {})).rejects.toThrow(/pin/i)
    const issuesAfterFailure = sdk.state.issues.length
    expect(issuesAfterFailure).toBeGreaterThan(0)
    expect(ctx.billing.quoteCalls).toHaveLength(0)

    const retried = await ctx.generation.generate('org_a', selection.id, sdk.clients, {})
    expect(retried.alreadyGenerated).toBe(false)
    expect(sdk.state.issues).toHaveLength(issuesAfterFailure)
    expect(ctx.billing.quoteCalls).toHaveLength(1)
    expect(ctx.baselines.baselines).toHaveLength(1)

    const again = await ctx.generation.generate('org_a', selection.id, sdk.clients, {})
    expect(again.alreadyGenerated).toBe(true)
    expect(sdk.state.issues).toHaveLength(issuesAfterFailure)
    expect(ctx.billing.quoteCalls).toHaveLength(1)
    expect(ctx.baselines.baselines).toHaveLength(1)
  })

  it('resumes after a failure midway through materialization without colliding on goal keys', async () => {
    const ctx = await priced()
    const sdk = createFakeSdk()
    const selection = await ctx.catalog.createSelection('org_a', {
      engagementId: 'eng_1',
      offeringId: ctx.restaurant.id,
      capabilities: [{ capabilityId: ctx.reservations.id, quantity: 1 }],
    })
    sdk.state.failIssueAt = 2
    await expect(ctx.generation.generate('org_a', selection.id, sdk.clients, {})).rejects.toThrow(/issue/i)
    expect(sdk.state.issues).toHaveLength(1)
    const goalsAfterFailure = sdk.state.goals.length
    expect((await ctx.catalog.getSelection('org_a', selection.id)).status).toBe('selected')

    const retried = await ctx.generation.generate('org_a', selection.id, sdk.clients, {})
    expect(retried.selection.status).toBe('generated')
    const expectedIssues = ctx.menu.requirements.length + ctx.reservations.requirements.length
    expect(sdk.state.issues).toHaveLength(expectedIssues)
    expect(sdk.state.goals.length).toBeGreaterThanOrEqual(goalsAfterFailure)
    expect(new Set(sdk.state.goals.map((goal) => goal.key)).size).toBe(sdk.state.goals.length)
    expect(retried.selection.generated!.issues).toHaveLength(expectedIssues)
    expect(ctx.billing.quoteCalls).toHaveLength(1)
  })

  it('lets only one of two concurrent generates proceed', async () => {
    const ctx = await priced()
    const sdk = createFakeSdk()
    const selection = await ctx.catalog.createSelection('org_a', {
      engagementId: 'eng_1',
      offeringId: ctx.restaurant.id,
      capabilities: [{ capabilityId: ctx.reservations.id, quantity: 1 }],
    })
    const results = await Promise.allSettled([
      ctx.generation.generate('org_a', selection.id, sdk.clients, {}),
      ctx.generation.generate('org_a', selection.id, sdk.clients, {}),
    ])
    expect(results.filter((entry) => entry.status === 'fulfilled')).toHaveLength(1)
    const rejected = results.find((entry) => entry.status === 'rejected') as PromiseRejectedResult
    expect(rejected.reason).toMatchObject({ status: 409 })
    expect(sdk.state.goals).toHaveLength(2)
    expect(ctx.billing.quoteCalls).toHaveLength(1)
    expect(ctx.baselines.baselines).toHaveLength(1)
  })

  it('prices decimal and integer Billing amounts exactly and refuses a null amount', async () => {
    const ctx = await priced()
    ctx.billing.setItem(item('itm_menu', '12.50'))
    ctx.billing.setItem(item('itm_res', '400'))
    const sdk = createFakeSdk()
    const selection = await ctx.catalog.createSelection('org_a', {
      engagementId: 'eng_1',
      offeringId: ctx.restaurant.id,
      capabilities: [{ capabilityId: ctx.reservations.id, quantity: 1 }],
    })
    const preview = await ctx.catalog.previewSelection('org_a', selection.id)
    expect(preview.totalsByCurrency).toEqual([{ currency: 'USD', amount: '1650' }])

    ctx.billing.setItem(item('itm_res', null))
    await expect(ctx.generation.generate('org_a', selection.id, sdk.clients, {})).rejects.toMatchObject({
      code: 'projects/delivery-library-billing-amount-missing',
    })
  })

  it.each(['draft', 'archived'] as const)('stops selling a linked item that is %s', async (status) => {
    const ctx = await priced()
    const sdk = createFakeSdk()
    const selection = await ctx.catalog.createSelection('org_a', {
      engagementId: 'eng_1',
      offeringId: ctx.restaurant.id,
      capabilities: [{ capabilityId: ctx.reservations.id, quantity: 1 }],
    })
    ctx.billing.setItem(item('itm_res', '40000', { status }))

    const capabilities = (await ctx.catalog.getCatalog('org_a')).offerings.flatMap((entry) => entry.capabilities)
    expect(capabilities.find((entry) => entry.id === ctx.reservations.id)!.prices[0]!.available).toBe(false)
    await expect(ctx.generation.generate('org_a', selection.id, sdk.clients, {})).rejects.toMatchObject({
      code: 'projects/delivery-library-billing-item-unavailable',
    })
    expect(ctx.billing.quoteCalls).toHaveLength(0)
  })

  it('turns a later selection change into a change order and never edits the baseline', async () => {
    const ctx = await priced()
    const sdk = createFakeSdk()
    const first = await ctx.catalog.createSelection('org_a', {
      engagementId: 'eng_1',
      offeringId: ctx.restaurant.id,
      capabilities: [{ capabilityId: ctx.reservations.id, quantity: 1 }],
    })
    await ctx.generation.generate('org_a', first.id, sdk.clients, {})
    const baselineCalls = ctx.baselines.baselines.length

    const second = await ctx.catalog.createSelection('org_a', {
      engagementId: 'eng_1',
      offeringId: ctx.restaurant.id,
      capabilities: [
        { capabilityId: ctx.reservations.id, quantity: 1 },
        { capabilityId: ctx.preorder.id, quantity: 1 },
      ],
    })
    const issuesBefore = sdk.state.issues.length
    const result = await ctx.generation.generate('org_a', second.id, sdk.clients, {})

    expect(result.mode).toBe('change-order')
    expect(ctx.baselines.baselines).toHaveLength(baselineCalls)
    expect(ctx.baselines.changeOrders).toHaveLength(1)
    const changeOrder = ctx.baselines.changeOrders[0]!
    expect(changeOrder.input.fromBaselineId).toBe('sbl_1')
    expect(changeOrder.input.issueIds).toHaveLength(ctx.preorder.requirements.length)
    expect(sdk.state.issues.length).toBe(issuesBefore + ctx.preorder.requirements.length)
    const scopeChanges = (changeOrder.input.impact as { scopeChanges: Array<{ kind: string }> }).scopeChanges
    expect(scopeChanges.every((entry) => entry.kind === 'added')).toBe(true)
    const lines = (changeOrder.quoteInput!.lines as Array<{ itemId: string }>).map((line) => line.itemId)
    expect(lines).toEqual(['itm_pre'])

    expect(result.selection.changeOrderId).toBe('cho_1')
    expect(result.selection.baselineId).toBe('sbl_1')
    expect((await ctx.catalog.getSelection('org_a', first.id)).status).toBe('superseded')
    await expect(ctx.generation.generate('org_a', first.id, sdk.clients, {})).rejects.toMatchObject({ status: 409 })
  })

  it('rejects an unchanged selection and a removal-only change creates a change order without a quote', async () => {
    const ctx = await priced()
    const sdk = createFakeSdk()
    const both = await ctx.catalog.createSelection('org_a', {
      engagementId: 'eng_1',
      offeringId: ctx.restaurant.id,
      capabilities: [
        { capabilityId: ctx.reservations.id, quantity: 1 },
        { capabilityId: ctx.preorder.id, quantity: 1 },
      ],
    })
    await ctx.generation.generate('org_a', both.id, sdk.clients, {})
    const same = await ctx.catalog.createSelection('org_a', {
      engagementId: 'eng_1',
      offeringId: ctx.restaurant.id,
      capabilities: [
        { capabilityId: ctx.reservations.id, quantity: 1 },
        { capabilityId: ctx.preorder.id, quantity: 1 },
      ],
    })
    await expect(ctx.generation.generate('org_a', same.id, sdk.clients, {})).rejects.toMatchObject({
      code: 'projects/delivery-library-no-selection-change',
    })
    const fewer = await ctx.catalog.createSelection('org_a', {
      engagementId: 'eng_1',
      offeringId: ctx.restaurant.id,
      capabilities: [{ capabilityId: ctx.reservations.id, quantity: 1 }],
    })
    const result = await ctx.generation.generate('org_a', fewer.id, sdk.clients, {})
    expect(result.mode).toBe('change-order')
    const changeOrder = ctx.baselines.changeOrders.at(-1)!
    expect((changeOrder.input.impact as { scopeChanges: Array<{ kind: string }> }).scopeChanges.map((entry) => entry.kind)).toEqual(['removed'])
    expect(changeOrder.quoteInput).toBeUndefined()
  })

  it('needs a Billing project, a priced capability and one currency to draft a quote', async () => {
    const noProject = await priced()
    const sdk = createFakeSdk()
    const withoutBilling = createGenerationService({
      catalog: noProject.catalog,
      prisma: () => noProject.prisma,
      billing: noProject.billing.billing,
      engagements: createEngagements({ eng_1: { billingProjectId: null } }),
      baselines: noProject.baselines.double,
      resolvePin: async (path, commitSha) => fakePin(path, commitSha),
    })
    const selection = await noProject.catalog.createSelection('org_a', {
      engagementId: 'eng_1',
      offeringId: noProject.restaurant.id,
      capabilities: [{ capabilityId: noProject.menu.id, quantity: 1 }],
    })
    await expect(withoutBilling.generate('org_a', selection.id, sdk.clients, {})).rejects.toMatchObject({ status: 422 })
    expect(sdk.state.issues).toHaveLength(0)

    const unpriced = await setup()
    const sdk2 = createFakeSdk()
    const sel = await unpriced.catalog.createSelection('org_a', {
      engagementId: 'eng_1',
      offeringId: unpriced.restaurant.id,
      capabilities: [{ capabilityId: unpriced.menu.id, quantity: 1 }],
    })
    await expect(unpriced.generation.generate('org_a', sel.id, sdk2.clients, {})).rejects.toMatchObject({
      code: 'projects/delivery-library-no-priced-capabilities',
    })
  })
})
