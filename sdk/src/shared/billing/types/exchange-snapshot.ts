/** The exchange rate Billing froze on a posted document. */
export interface ExchangeSnapshot {
  /** Units of base currency per unit of the document currency. */
  exchangeRate?: string | null
  baseCurrency?: string | null
  /** Integer minor units in the base currency. */
  baseCurrencyTotal?: string | null
}
