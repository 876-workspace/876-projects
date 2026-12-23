import { z } from 'zod'

/** Schema fields of an `ExchangeSnapshot`, shared by posted documents. */
export const exchangeSnapshotFields = {
  exchangeRate: z.string().nullish(),
  baseCurrency: z.string().nullish(),
  baseCurrencyTotal: z.string().nullish(),
}
