import { randomUUID } from 'node:crypto'

import {
  Prisma,
  type PrismaClient,
} from '../../../db/generated/prisma/client.js'
import { billingAmountToMinor, type CatalogBilling, type CatalogBillingItem } from './billing.js'
import { CatalogError, conflict, invalid, notFound } from './errors.js'
import {
  catalogRequirementSchema,
  integrationTargetSchema,
  type CatalogRequirement,
  type CreateSelectionInput,
  type IntegrationTarget,
  type SelectedCapability,
} from './schemas.js'
import { z } from 'zod'

type Row = Record<string, unknown>

/** The delegates the catalog uses; tests supply an in-memory implementation. */
export type CatalogPrisma = Pick<
  PrismaClient,
  'tenant' | 'offering' | 'capability' | 'capabilityPrice' | 'capabilityStarter' | 'engagementSelection' | '$transaction'
>

export type CatalogEngagement = {
  id: string
  name: string
  billingCustomerId: string
  billingProjectId: string | null
  projects: Array<{ projectId: string; role: string }>
}

export type CatalogEngagements = {
  getEngagement(
    organizationId: string,
    engagementId: string
  ): Promise<
    | { data: CatalogEngagement; error: null }
    | { data: null; error: { code: string; message: string; httpStatus?: number } }
  >
}

export type CatalogServiceDeps = {
  prisma: () => CatalogPrisma
  billing: CatalogBilling
  engagements: CatalogEngagements
  now?: () => number
}

export type OfferingDto = {
  object: 'projects.delivery-library.offering'
  id: string
  name: string
  kind: string
  description: string
  baseCapabilityId: string | null
  status: string
  createdAt: number
  updatedAt: number
}

export type PriceLinkDto = {
  object: 'projects.delivery-library.capability-price'
  id: string
  capabilityId: string
  billingItemId: string
  pricing: 'fixed' | 'per_unit'
  unitLabel: string | null
}

export type StarterLinkDto = {
  object: 'projects.delivery-library.capability-starter'
  id: string
  capabilityId: string
  path: string
  commitSha: string
}

export type CapabilityDto = {
  object: 'projects.delivery-library.capability'
  id: string
  offeringId: string | null
  name: string
  description: string
  kind: 'base' | 'addon' | 'integration'
  requirements: CatalogRequirement[]
  effortMinHours: number
  effortMaxHours: number
  integrationTarget: IntegrationTarget | null
  prices: PriceLinkDto[]
  starters: StarterLinkDto[]
  createdAt: number
  updatedAt: number
}

/** A price link with the amount Billing reports right now. Amounts are never stored. */
export type ResolvedPriceDto = PriceLinkDto & {
  itemName: string | null
  /** Minor-unit integer string from Billing, or null when Billing has no default amount. */
  unitAmount: string | null
  currency: string | null
  available: boolean
}

export type ResolvedCapabilityDto = Omit<CapabilityDto, 'prices'> & { prices: ResolvedPriceDto[] }

export type CatalogDto = {
  object: 'projects.delivery-library.catalog'
  offerings: Array<OfferingDto & { capabilities: ResolvedCapabilityDto[] }>
  sharedCapabilities: ResolvedCapabilityDto[]
}

export type SelectionStarterDto = {
  capabilityId: string
  path: string
  commitSha: string
}

export type SelectionCatalogRowsDto = {
  offeringId: string
  capabilityIds: string[]
  priceLinkIds: string[]
  starterIds: string[]
}

export type SelectionGeneratedDto = {
  goals: Array<{ id: string; key: string; name: string; capabilityId: string }>
  issues: Array<{
    issueId: string
    identifier: string
    title: string
    capabilityId: string
    acceptanceCriterionIds: string[]
  }>
  resourcePinIds: string[]
  pinsCreated: boolean
}

export type SelectionDto = {
  object: 'projects.delivery-library.engagement-selection'
  id: string
  engagementId: string
  offeringId: string
  capabilities: SelectedCapability[]
  starters: SelectionStarterDto[]
  catalogRows: SelectionCatalogRowsDto
  status: 'selected' | 'generating' | 'generated' | 'superseded'
  supersedesId: string | null
  projectId: string | null
  baselineId: string | null
  quoteId: string | null
  changeOrderId: string | null
  generated: SelectionGeneratedDto | null
  createdAt: number
  updatedAt: number
}

export type PreviewLineDto = {
  capabilityId: string
  capabilityName: string
  priceLinkId: string
  billingItemId: string
  itemName: string | null
  pricing: 'fixed' | 'per_unit'
  unitLabel: string | null
  quantity: number
  unitAmount: string | null
  currency: string | null
  /** unitAmount times quantity in minor units, or null when Billing has no amount. */
  lineAmount: string | null
}

export type SelectionPreviewDto = {
  object: 'projects.delivery-library.selection-preview'
  selectionId: string
  lines: PreviewLineDto[]
  unpricedCapabilityIds: string[]
  totalsByCurrency: Array<{ currency: string; amount: string }>
}

const requirementsSchema = z.array(catalogRequirementSchema)
const selectedCapabilitiesSchema = z.array(
  z.object({ capabilityId: z.string(), quantity: z.number().int().min(1) })
)

export const newCatalogId = (prefix: 'off' | 'cap' | 'cpr' | 'cst' | 'esl'): string =>
  `${prefix}_${randomUUID().replaceAll('-', '')}`

const num = (value: bigint | number): number => Number(value)

function toOffering(row: Row): OfferingDto {
  return {
    object: 'projects.delivery-library.offering',
    id: row.id as string,
    name: row.name as string,
    kind: row.kind as string,
    description: row.description as string,
    baseCapabilityId: (row.baseCapabilityId as string | null) ?? null,
    status: row.status as string,
    createdAt: num(row.createdAt as bigint),
    updatedAt: num(row.updatedAt as bigint),
  }
}

function toPrice(row: Row): PriceLinkDto {
  return {
    object: 'projects.delivery-library.capability-price',
    id: row.id as string,
    capabilityId: row.capabilityId as string,
    billingItemId: row.billingItemId as string,
    pricing: row.pricing as 'fixed' | 'per_unit',
    unitLabel: (row.unitLabel as string | null) ?? null,
  }
}

function toStarter(row: Row): StarterLinkDto {
  return {
    object: 'projects.delivery-library.capability-starter',
    id: row.id as string,
    capabilityId: row.capabilityId as string,
    path: row.path as string,
    commitSha: row.commitSha as string,
  }
}

function toCapability(row: Row, prices: Row[], starters: Row[]): CapabilityDto {
  const target = row.integrationTarget
  return {
    object: 'projects.delivery-library.capability',
    id: row.id as string,
    offeringId: (row.offeringId as string | null) ?? null,
    name: row.name as string,
    description: row.description as string,
    kind: row.kind as CapabilityDto['kind'],
    requirements: requirementsSchema.parse(row.requirements ?? []),
    effortMinHours: row.effortMinHours as number,
    effortMaxHours: row.effortMaxHours as number,
    integrationTarget: target ? integrationTargetSchema.parse(target) : null,
    prices: prices.map(toPrice),
    starters: starters.map(toStarter),
    createdAt: num(row.createdAt as bigint),
    updatedAt: num(row.updatedAt as bigint),
  }
}

function toSelection(row: Row): SelectionDto {
  return {
    object: 'projects.delivery-library.engagement-selection',
    id: row.id as string,
    engagementId: row.engagementId as string,
    offeringId: row.offeringId as string,
    capabilities: selectedCapabilitiesSchema.parse(row.capabilities),
    starters: row.starters as SelectionStarterDto[],
    catalogRows: row.catalogRows as SelectionCatalogRowsDto,
    status: row.status as SelectionDto['status'],
    supersedesId: (row.supersedesId as string | null) ?? null,
    projectId: (row.projectId as string | null) ?? null,
    baselineId: (row.baselineId as string | null) ?? null,
    quoteId: (row.quoteId as string | null) ?? null,
    changeOrderId: (row.changeOrderId as string | null) ?? null,
    generated: (row.generated as SelectionGeneratedDto | null) ?? null,
    createdAt: num(row.createdAt as bigint),
    updatedAt: num(row.updatedAt as bigint),
  }
}

export type CatalogService = ReturnType<typeof createCatalogService>

export function createCatalogService(deps: CatalogServiceDeps) {
  const db = () => deps.prisma()
  const nowSeconds = () => BigInt(Math.floor((deps.now?.() ?? Date.now()) / 1000))

  async function tenantIdFor(organizationId: string): Promise<string> {
    const tenant = await db().tenant.findUnique({
      where: { organizationId },
      select: { id: true },
    })
    if (!tenant) {
      throw new CatalogError(404, 'projects/tenant-not-found', 'The organization has no Projects tenant.', {
        details: { organizationId },
      })
    }
    return tenant.id
  }

  async function requireOffering(tenantId: string, id: string): Promise<Row> {
    const row = await db().offering.findFirst({ where: { id, tenantId } })
    if (!row) throw notFound('offering', 'offeringId')
    return row as Row
  }

  async function requireCapability(tenantId: string, id: string): Promise<Row> {
    const row = await db().capability.findFirst({ where: { id, tenantId } })
    if (!row) throw notFound('capability', 'capabilityId')
    return row as Row
  }

  async function loadCapabilities(
    tenantId: string,
    where: Prisma.CapabilityWhereInput
  ): Promise<CapabilityDto[]> {
    const rows = (await db().capability.findMany({
      where: { ...where, tenantId },
      orderBy: { createdAt: 'asc' },
    })) as Row[]
    if (rows.length === 0) return []
    const ids = rows.map((row) => row.id as string)
    const [prices, starters] = await Promise.all([
      db().capabilityPrice.findMany({
        where: { tenantId, capabilityId: { in: ids } },
        orderBy: { createdAt: 'asc' },
      }) as Promise<Row[]>,
      db().capabilityStarter.findMany({
        where: { tenantId, capabilityId: { in: ids } },
        orderBy: { createdAt: 'asc' },
      }) as Promise<Row[]>,
    ])
    return rows.map((row) =>
      toCapability(
        row,
        prices.filter((price) => price.capabilityId === row.id),
        starters.filter((starter) => starter.capabilityId === row.id)
      )
    )
  }

  /** Reads Billing items once per call; amounts are returned, never persisted. */
  function createItemResolver(organizationId: string) {
    const cache = new Map<string, Promise<CatalogBillingItem | null>>()
    return (itemId: string): Promise<CatalogBillingItem | null> => {
      const hit = cache.get(itemId)
      if (hit) return hit
      const pending = (async () => {
        const client = deps.billing.createClient()
        if (!client.items?.retrieve) {
          throw new CatalogError(502, 'projects/billing-unavailable', 'The billing service is currently unavailable.')
        }
        let result
        try {
          result = await client.items.retrieve(organizationId, itemId)
        } catch {
          throw new CatalogError(502, 'projects/billing-unavailable', 'The billing service is currently unavailable.')
        }
        if (result.error !== null) {
          if (/not[-_]?found|resource_missing|missing/i.test(result.error.code)) return null
          throw new CatalogError(502, 'projects/billing-unavailable', 'The billing service is currently unavailable.', {
            details: { upstreamCode: result.error.code },
          })
        }
        return result.data
      })()
      cache.set(itemId, pending)
      return pending
    }
  }

  async function resolveCapability(
    capability: CapabilityDto,
    resolveItem: (id: string) => Promise<CatalogBillingItem | null>
  ): Promise<ResolvedCapabilityDto> {
    const prices = await Promise.all(
      capability.prices.map(async (price): Promise<ResolvedPriceDto> => {
        const item = await resolveItem(price.billingItemId)
        return {
          ...price,
          itemName: item?.name ?? null,
          unitAmount: item?.defaultSellingAmount ?? null,
          currency: item?.defaultSellingCurrency ?? null,
          available: item?.status === 'active',
        }
      })
    )
    return { ...capability, prices }
  }

  async function validateSelection(
    tenantId: string,
    input: CreateSelectionInput
  ): Promise<{
    offering: Row
    capabilities: CapabilityDto[]
    selected: SelectedCapability[]
  }> {
    const offering = await requireOffering(tenantId, input.offeringId)
    if (offering.status !== 'active') {
      throw invalid('Retired offerings cannot be selected.', 'offeringId')
    }
    const selected = new Map<string, SelectedCapability>()
    for (const entry of input.capabilities) {
      if (selected.has(entry.capabilityId)) {
        throw invalid('A capability can be selected only once.', 'capabilities')
      }
      selected.set(entry.capabilityId, entry)
    }
    const baseId = (offering.baseCapabilityId as string | null) ?? null
    if (baseId && !selected.has(baseId)) {
      selected.set(baseId, { capabilityId: baseId, quantity: 1 })
    }
    const capabilities = await loadCapabilities(tenantId, { id: { in: [...selected.keys()] } })
    for (const id of selected.keys()) {
      const capability = capabilities.find((item) => item.id === id)
      if (!capability) throw notFound('capability', 'capabilities')
      if (capability.offeringId !== null && capability.offeringId !== offering.id) {
        throw invalid('The capability does not belong to the offering.', 'capabilities')
      }
      const quantity = selected.get(id)!.quantity
      if (quantity > 1 && !capability.prices.some((price) => price.pricing === 'per_unit')) {
        throw invalid('Only capabilities with a per-unit price can have a quantity above one.', 'capabilities')
      }
    }
    return { offering, capabilities, selected: [...selected.values()] }
  }

  return {
    tenantIdFor,
    nowSeconds,
    toSelection,

    // Offerings
    async listOfferings(organizationId: string, query: { status?: 'active' | 'retired' } = {}) {
      const tenantId = await tenantIdFor(organizationId)
      const rows = (await db().offering.findMany({
        where: { tenantId, ...(query.status ? { status: query.status } : {}) },
        orderBy: { createdAt: 'asc' },
      })) as Row[]
      return rows.map(toOffering)
    },

    async getOffering(organizationId: string, id: string) {
      const tenantId = await tenantIdFor(organizationId)
      const offering = toOffering(await requireOffering(tenantId, id))
      const capabilities = await loadCapabilities(tenantId, { offeringId: id })
      return { ...offering, capabilities }
    },

    async createOffering(
      organizationId: string,
      input: { name: string; kind: string; description: string; status: string }
    ) {
      const tenantId = await tenantIdFor(organizationId)
      const now = nowSeconds()
      const row = await db().offering.create({
        data: {
          id: newCatalogId('off'),
          tenantId,
          name: input.name,
          kind: input.kind,
          description: input.description,
          baseCapabilityId: null,
          status: input.status,
          createdAt: now,
          updatedAt: now,
        },
      })
      return toOffering(row as Row)
    },

    async updateOffering(
      organizationId: string,
      id: string,
      input: {
        name?: string
        kind?: string
        description?: string
        status?: string
        baseCapabilityId?: string | null
      }
    ) {
      const tenantId = await tenantIdFor(organizationId)
      await requireOffering(tenantId, id)
      if (input.baseCapabilityId) {
        const base = await requireCapability(tenantId, input.baseCapabilityId)
        if (base.offeringId !== id || base.kind !== 'base') {
          throw invalid('The base capability must be a base-kind capability of this offering.', 'baseCapabilityId')
        }
      }
      await db().offering.updateMany({
        where: { id, tenantId },
        data: { ...input, updatedAt: nowSeconds() },
      })
      return toOffering(await requireOffering(tenantId, id))
    },

    async deleteOffering(organizationId: string, id: string) {
      const tenantId = await tenantIdFor(organizationId)
      await requireOffering(tenantId, id)
      const [capabilityCount, selectionCount] = await Promise.all([
        db().capability.count({ where: { tenantId, offeringId: id } }),
        db().engagementSelection.count({ where: { tenantId, offeringId: id } }),
      ])
      if (capabilityCount > 0 || selectionCount > 0) {
        throw conflict('An offering with capabilities or engagement selections cannot be deleted; retire it instead.')
      }
      await db().offering.deleteMany({ where: { id, tenantId } })
    },

    // Capabilities
    async listCapabilities(organizationId: string, query: { offeringId?: string } = {}) {
      const tenantId = await tenantIdFor(organizationId)
      return loadCapabilities(tenantId, query.offeringId ? { offeringId: query.offeringId } : {})
    },

    async getCapability(organizationId: string, id: string) {
      const tenantId = await tenantIdFor(organizationId)
      await requireCapability(tenantId, id)
      return (await loadCapabilities(tenantId, { id }))[0]!
    },

    async createCapability(
      organizationId: string,
      input: {
        offeringId: string | null
        name: string
        description: string
        kind: string
        requirements: CatalogRequirement[]
        effortMinHours: number
        effortMaxHours: number
        integrationTarget: IntegrationTarget | null
      }
    ) {
      const tenantId = await tenantIdFor(organizationId)
      if (input.offeringId) await requireOffering(tenantId, input.offeringId)
      const now = nowSeconds()
      const id = newCatalogId('cap')
      await db().capability.create({
        data: {
          id,
          tenantId,
          offeringId: input.offeringId,
          name: input.name,
          description: input.description,
          kind: input.kind,
          requirements: input.requirements,
          effortMinHours: input.effortMinHours,
          effortMaxHours: input.effortMaxHours,
          integrationTarget: input.integrationTarget ?? undefined,
          createdAt: now,
          updatedAt: now,
        },
      })
      return (await loadCapabilities(tenantId, { id }))[0]!
    },

    async updateCapability(
      organizationId: string,
      id: string,
      input: Partial<{
        name: string
        description: string
        kind: string
        requirements: CatalogRequirement[]
        effortMinHours: number
        effortMaxHours: number
        integrationTarget: IntegrationTarget | null
      }>
    ) {
      const tenantId = await tenantIdFor(organizationId)
      const existing = await requireCapability(tenantId, id)
      const kind = input.kind ?? (existing.kind as string)
      const target = input.integrationTarget !== undefined ? input.integrationTarget : existing.integrationTarget
      if (kind === 'integration' && !target) {
        throw invalid('An integration capability must name its integration target.', 'integrationTarget')
      }
      const min = input.effortMinHours ?? (existing.effortMinHours as number)
      const max = input.effortMaxHours ?? (existing.effortMaxHours as number)
      if (max < min) throw invalid('effortMaxHours must be greater than or equal to effortMinHours.', 'effortMaxHours')
      const { integrationTarget, ...rest } = input
      await db().capability.updateMany({
        where: { id, tenantId },
        data: {
          ...rest,
          ...(integrationTarget !== undefined
            ? { integrationTarget: integrationTarget ?? Prisma.DbNull }
            : {}),
          updatedAt: nowSeconds(),
        },
      })
      return (await loadCapabilities(tenantId, { id }))[0]!
    },

    async deleteCapability(organizationId: string, id: string) {
      const tenantId = await tenantIdFor(organizationId)
      const capability = await requireCapability(tenantId, id)
      const offerings = (await db().offering.findMany({ where: { tenantId, baseCapabilityId: id } })) as Row[]
      if (offerings.length > 0) {
        throw conflict('A base capability cannot be deleted while it is the base of an offering.')
      }
      const selections = (await db().engagementSelection.findMany({
        where: { tenantId },
        select: { capabilities: true },
      })) as Row[]
      const used = selections.some((row) =>
        selectedCapabilitiesSchema.parse(row.capabilities).some((entry) => entry.capabilityId === id)
      )
      if (used) throw conflict('A capability used by an engagement selection cannot be deleted.')
      await db().capabilityPrice.deleteMany({ where: { tenantId, capabilityId: capability.id as string } })
      await db().capabilityStarter.deleteMany({ where: { tenantId, capabilityId: capability.id as string } })
      await db().capability.deleteMany({ where: { id, tenantId } })
    },

    // Price links: the Billing item is validated, never copied.
    async addPriceLink(
      organizationId: string,
      capabilityId: string,
      input: { billingItemId: string; pricing: 'fixed' | 'per_unit'; unitLabel: string | null }
    ) {
      const tenantId = await tenantIdFor(organizationId)
      await requireCapability(tenantId, capabilityId)
      const item = await createItemResolver(organizationId)(input.billingItemId)
      if (!item) {
        throw invalid('The Billing item could not be found.', 'billingItemId')
      }
      if (item.status !== 'active') throw invalid('The Billing item is inactive.', 'billingItemId')
      const duplicate = await db().capabilityPrice.findFirst({
        where: { tenantId, capabilityId, billingItemId: input.billingItemId },
      })
      if (duplicate) throw conflict('The capability already links this Billing item.')
      const now = nowSeconds()
      const row = await db().capabilityPrice.create({
        data: {
          id: newCatalogId('cpr'),
          tenantId,
          capabilityId,
          billingItemId: input.billingItemId,
          pricing: input.pricing,
          unitLabel: input.unitLabel,
          createdAt: now,
          updatedAt: now,
        },
      })
      return toPrice(row as Row)
    },

    async removePriceLink(organizationId: string, capabilityId: string, priceId: string) {
      const tenantId = await tenantIdFor(organizationId)
      const removed = await db().capabilityPrice.deleteMany({
        where: { id: priceId, tenantId, capabilityId },
      })
      if (removed.count === 0) throw notFound('price-link', 'priceId')
    },

    // Starter links: pinned by commit SHA, verified by the caller against the library.
    async addStarterLink(
      organizationId: string,
      capabilityId: string,
      input: { path: string; commitSha: string }
    ) {
      const tenantId = await tenantIdFor(organizationId)
      await requireCapability(tenantId, capabilityId)
      const duplicate = await db().capabilityStarter.findFirst({
        where: { tenantId, capabilityId, path: input.path },
      })
      if (duplicate) throw conflict('The capability already links this starter path.')
      const row = await db().capabilityStarter.create({
        data: {
          id: newCatalogId('cst'),
          tenantId,
          capabilityId,
          path: input.path,
          commitSha: input.commitSha,
          createdAt: nowSeconds(),
        },
      })
      return toStarter(row as Row)
    },

    async removeStarterLink(organizationId: string, capabilityId: string, starterId: string) {
      const tenantId = await tenantIdFor(organizationId)
      const removed = await db().capabilityStarter.deleteMany({
        where: { id: starterId, tenantId, capabilityId },
      })
      if (removed.count === 0) throw notFound('starter-link', 'starterId')
    },

    /** Catalog with prices resolved from Billing now. */
    async getCatalog(
      organizationId: string,
      query: { offeringId?: string; status?: 'active' | 'retired' } = {}
    ): Promise<CatalogDto> {
      const tenantId = await tenantIdFor(organizationId)
      const offeringRows = (await db().offering.findMany({
        where: {
          tenantId,
          ...(query.offeringId ? { id: query.offeringId } : {}),
          ...(query.status ? { status: query.status } : {}),
        },
        orderBy: { createdAt: 'asc' },
      })) as Row[]
      if (query.offeringId && offeringRows.length === 0) throw notFound('offering', 'offeringId')
      const capabilities = await loadCapabilities(tenantId, {})
      const resolveItem = createItemResolver(organizationId)
      const resolved = await Promise.all(capabilities.map((item) => resolveCapability(item, resolveItem)))
      return {
        object: 'projects.delivery-library.catalog',
        offerings: offeringRows.map((row) => ({
          ...toOffering(row),
          capabilities: resolved.filter((item) => item.offeringId === row.id),
        })),
        sharedCapabilities: resolved.filter((item) => item.offeringId === null),
      }
    },

    // Selections
    async createSelection(organizationId: string, input: CreateSelectionInput): Promise<SelectionDto> {
      const tenantId = await tenantIdFor(organizationId)
      const engagement = await deps.engagements.getEngagement(organizationId, input.engagementId)
      if (engagement.error !== null) {
        throw new CatalogError(engagement.error.httpStatus ?? 404, engagement.error.code, engagement.error.message, {
          param: 'engagementId',
        })
      }
      const { offering, capabilities, selected } = await validateSelection(tenantId, input)
      const starters: SelectionStarterDto[] = []
      const starterIds: string[] = []
      const priceLinkIds: string[] = []
      for (const entry of selected) {
        const capability = capabilities.find((item) => item.id === entry.capabilityId)!
        for (const starter of capability.starters) {
          starters.push({ capabilityId: capability.id, path: starter.path, commitSha: starter.commitSha })
          starterIds.push(starter.id)
        }
        for (const price of capability.prices) priceLinkIds.push(price.id)
      }
      const now = nowSeconds()
      const catalogRows: SelectionCatalogRowsDto = {
        offeringId: offering.id as string,
        capabilityIds: selected.map((entry) => entry.capabilityId),
        priceLinkIds,
        starterIds,
      }
      const row = await db().engagementSelection.create({
        data: {
          id: newCatalogId('esl'),
          tenantId,
          engagementId: input.engagementId,
          offeringId: input.offeringId,
          capabilities: selected,
          starters,
          catalogRows,
          status: 'selected',
          createdAt: now,
          updatedAt: now,
        },
      })
      return toSelection(row as Row)
    },

    async getSelection(organizationId: string, id: string): Promise<SelectionDto> {
      const tenantId = await tenantIdFor(organizationId)
      const row = await db().engagementSelection.findFirst({ where: { id, tenantId } })
      if (!row) throw notFound('selection', 'selectionId')
      return toSelection(row as Row)
    },

    async listSelections(organizationId: string, engagementId: string): Promise<SelectionDto[]> {
      const tenantId = await tenantIdFor(organizationId)
      const rows = (await db().engagementSelection.findMany({
        where: { tenantId, engagementId },
        orderBy: { createdAt: 'asc' },
      })) as Row[]
      return rows.map(toSelection)
    },

    /** Resolved price lines for a selection; nothing is stored. */
    async previewSelection(organizationId: string, id: string): Promise<SelectionPreviewDto> {
      const tenantId = await tenantIdFor(organizationId)
      const row = await db().engagementSelection.findFirst({ where: { id, tenantId } })
      if (!row) throw notFound('selection', 'selectionId')
      const selection = toSelection(row as Row)
      const lines = await priceLines(organizationId, tenantId, selection.capabilities)
      return {
        object: 'projects.delivery-library.selection-preview',
        selectionId: selection.id,
        lines: lines.lines,
        unpricedCapabilityIds: lines.unpricedCapabilityIds,
        totalsByCurrency: totals(lines.lines),
      }
    },

    priceLines: (organizationId: string, capabilities: SelectedCapability[]) =>
      tenantIdFor(organizationId).then((tenantId) => priceLines(organizationId, tenantId, capabilities)),

    loadCapabilityDtos: (organizationId: string, ids: string[]) =>
      tenantIdFor(organizationId).then((tenantId) =>
        loadCapabilities(tenantId, { id: { in: ids } })
      ),

    async getOfferingRow(organizationId: string, id: string): Promise<OfferingDto> {
      const tenantId = await tenantIdFor(organizationId)
      return toOffering(await requireOffering(tenantId, id))
    },
  }

  async function priceLines(
    organizationId: string,
    tenantId: string,
    selected: SelectedCapability[]
  ): Promise<{ lines: PreviewLineDto[]; unpricedCapabilityIds: string[] }> {
    const capabilities = await loadCapabilities(tenantId, {
      id: { in: selected.map((entry) => entry.capabilityId) },
    })
    const resolveItem = createItemResolver(organizationId)
    const lines: PreviewLineDto[] = []
    const unpricedCapabilityIds: string[] = []
    for (const entry of selected) {
      const capability = capabilities.find((item) => item.id === entry.capabilityId)
      if (!capability) throw notFound('capability', 'capabilities')
      if (capability.prices.length === 0) unpricedCapabilityIds.push(capability.id)
      for (const price of capability.prices) {
        const item = await resolveItem(price.billingItemId)
        if (!item || item.status !== 'active') {
          throw new CatalogError(
            422,
            'projects/delivery-library-billing-item-unavailable',
            'A linked Billing item is missing or inactive.',
            { details: { capabilityId: capability.id, billingItemId: price.billingItemId } }
          )
        }
        const quantity = price.pricing === 'per_unit' ? entry.quantity : 1
        lines.push({
          capabilityId: capability.id,
          capabilityName: capability.name,
          priceLinkId: price.id,
          billingItemId: price.billingItemId,
          itemName: item.name,
          pricing: price.pricing,
          unitLabel: price.unitLabel,
          quantity,
          unitAmount: item.defaultSellingAmount,
          currency: item.defaultSellingCurrency,
          lineAmount: lineAmountOf(item.defaultSellingAmount, item.defaultSellingCurrency, quantity, capability.id, price.billingItemId),
        })
      }
    }
    return { lines, unpricedCapabilityIds }
  }
}

function totals(lines: PreviewLineDto[]): Array<{ currency: string; amount: string }> {
  const sums = new Map<string, bigint>()
  for (const line of lines) {
    if (line.lineAmount === null || line.currency === null) continue
    sums.set(line.currency, (sums.get(line.currency) ?? 0n) + BigInt(line.lineAmount))
  }
  return [...sums.entries()].map(([currency, amount]) => ({ currency, amount: amount.toString() }))
}

function lineAmountOf(
  amount: string | null,
  currency: string | null,
  quantity: number,
  capabilityId: string,
  billingItemId: string
): string | null {
  if (amount === null) return null
  const minor = billingAmountToMinor(amount, currency)
  if (minor === null) {
    throw new CatalogError(
      422,
      'projects/delivery-library-billing-amount-invalid',
      'A linked Billing item has an amount that cannot be read exactly.',
      { details: { capabilityId, billingItemId } }
    )
  }
  return (minor * BigInt(quantity)).toString()
}
