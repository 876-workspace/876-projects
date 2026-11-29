import type {
  CatalogDto,
  ResolvedCapabilityDto,
} from '@876/projects/delivery-library'

type CatalogOffering = CatalogDto['offerings'][number]

export type SelectionPick = { capabilityId: string; quantity: number }

export type PreviewLine = {
  capabilityId: string
  capabilityName: string
  itemName: string | null
  pricing: 'fixed' | 'per_unit'
  unitLabel: string | null
  quantity: number
  unitAmount: string | null
  currency: string | null
  lineAmount: string | null
  available: boolean
}

export type CatalogSelectionPreview = {
  picks: SelectionPick[]
  lines: PreviewLine[]
  unpricedCapabilityIds: string[]
  totalsByCurrency: Array<{ currency: string; amount: string }>
}

/** Capabilities a client may pick for an offering: its own plus shared ones. */
export function selectableCapabilities(
  offering: CatalogOffering,
  shared: readonly ResolvedCapabilityDto[]
): ResolvedCapabilityDto[] {
  return [...offering.capabilities, ...shared]
}

/**
 * Prices a selection from the Billing-resolved catalog amounts for display.
 * The base capability is always part of the selection. Nothing is stored.
 */
export function previewCatalogSelection(
  offering: CatalogOffering,
  shared: readonly ResolvedCapabilityDto[],
  requested: readonly SelectionPick[]
): CatalogSelectionPreview {
  const available = selectableCapabilities(offering, shared)
  const picks = new Map<string, number>()
  for (const pick of requested) {
    if (available.some((item) => item.id === pick.capabilityId)) {
      picks.set(pick.capabilityId, Math.max(1, Math.trunc(pick.quantity)))
    }
  }
  if (offering.baseCapabilityId && !picks.has(offering.baseCapabilityId)) {
    picks.set(offering.baseCapabilityId, 1)
  }

  const lines: PreviewLine[] = []
  const unpricedCapabilityIds: string[] = []
  for (const [capabilityId, quantity] of picks) {
    const capability = available.find((item) => item.id === capabilityId)!
    if (capability.prices.length === 0) unpricedCapabilityIds.push(capabilityId)
    for (const price of capability.prices) {
      const lineQuantity = price.pricing === 'per_unit' ? quantity : 1
      lines.push({
        capabilityId,
        capabilityName: capability.name,
        itemName: price.itemName,
        pricing: price.pricing,
        unitLabel: price.unitLabel,
        quantity: lineQuantity,
        unitAmount: price.unitAmount,
        currency: price.currency,
        lineAmount:
          price.unitAmount === null
            ? null
            : (BigInt(price.unitAmount) * BigInt(lineQuantity)).toString(),
        available: price.available,
      })
    }
  }

  const sums = new Map<string, bigint>()
  for (const line of lines) {
    if (line.lineAmount === null || line.currency === null) continue
    sums.set(line.currency, (sums.get(line.currency) ?? 0n) + BigInt(line.lineAmount))
  }
  return {
    picks: [...picks].map(([capabilityId, quantity]) => ({ capabilityId, quantity })),
    lines,
    unpricedCapabilityIds,
    totalsByCurrency: [...sums].map(([currency, amount]) => ({
      currency,
      amount: amount.toString(),
    })),
  }
}
