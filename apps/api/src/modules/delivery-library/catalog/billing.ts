import type { CustomersBillingClient } from '../../customers/billing.js'

import {
  currencyMinorUnitDigits,
  parseDecimalToMinorUnits,
} from '@876/projects/shared/core/lib/money/index'

export type CatalogBillingItem = {
  id: string
  name: string
  unit: string | null
  /** Only an active item is offered or sold. */
  status: 'draft' | 'active' | 'archived'
  /** Minor-unit integer string, or a major-unit decimal such as "12.50". Never stored by the catalog. */
  defaultSellingAmount: string | null
  defaultSellingCurrency: string | null
}

export type CatalogBillingResult<T> =
  | { data: T; error: null }
  | { data: null; error: { code: string; message: string } }

/**
 * The typed Billing client the catalog reads prices from: `items` for price
 * links, plus the Customers quote operations used to draft quotes.
 */
export type CatalogBillingClient = CustomersBillingClient & {
  items?: {
    retrieve(
      organizationId: string,
      itemId: string
    ): Promise<CatalogBillingResult<CatalogBillingItem>>
  }
}

/** Assignable to `CustomersBilling`: the catalog client only adds `items`. */
export type CatalogBilling = {
  createClient(): CatalogBillingClient
}

/**
 * Exact minor units for a Billing amount: an integer string is already minor
 * units; a decimal string is major units and is converted with string
 * arithmetic. Returns null for an amount that cannot be read exactly.
 */
export function billingAmountToMinor(amount: string, currency: string | null): bigint | null {
  const trimmed = amount.trim()
  if (/^-?\d+$/.test(trimmed)) return BigInt(trimmed)
  if (currency === null) return null
  return parseDecimalToMinorUnits(trimmed, currencyMinorUnitDigits(currency))
}
