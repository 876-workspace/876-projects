import { z } from 'zod'

export const USAGE_BUDGET_KEY = 'usage.budget'

/** What a budget counts. The first is the default of the settings screen. */
export const USAGE_BUDGET_MEASURES = {
  cash: {
    label: 'Paid',
    description: 'Money charged beyond your subscriptions',
  },
  'api-value': {
    label: 'API-price value',
    description: 'What all usage would cost at API prices',
  },
} as const

/** A budget only warns; it never stops work. */
export const usageBudgetSchema = z.strictObject({
  period: z.literal('month'),
  amount: z.number().positive(),
  currency: z.string().regex(/^[A-Z]{3}$/),
  warnAtPercent: z.array(z.number().int().min(1).max(100)).max(5),
  measure: z.enum(['cash', 'api-value']),
})
export type UsageBudget = z.infer<typeof usageBudgetSchema>
