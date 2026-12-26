'use client'

import { useId, useState } from 'react'
import {
  USAGE_BUDGET_MEASURES,
  usageBudgetSchema,
  type UsageBudget,
} from '@876/projects/preferences'
import { Input } from '@/design-system/forms/input'
import { Label } from '@/design-system/forms/label'
import { RadioGroup, RadioGroupItem } from '@/design-system/forms/radio-group'

const MEASURES = Object.entries(USAGE_BUDGET_MEASURES) as [
  UsageBudget['measure'],
  { label: string; description: string },
][]

const percentages = (text: string) =>
  text
    .split(/[\s,%]+/)
    .filter(Boolean)
    .map(Number)

/** The fields of a monthly budget, as one JSON value in the form. */
export function UsageBudgetFields({
  name,
  value,
  labelledBy,
  disabled,
}: {
  name: string
  value: unknown
  labelledBy: string
  disabled: boolean
}) {
  const stored = usageBudgetSchema.safeParse(value).data
  const [amount, setAmount] = useState(stored ? String(stored.amount) : '')
  const [currency, setCurrency] = useState(stored?.currency ?? 'USD')
  const [warnings, setWarnings] = useState(
    (stored?.warnAtPercent ?? [80, 100]).join(', ')
  )
  const [measure, setMeasure] = useState<UsageBudget['measure']>(
    stored?.measure ?? 'cash'
  )
  const id = useId()
  // Without an amount there is no budget.
  const budget =
    amount.trim() === ''
      ? null
      : {
          period: 'month',
          amount: Number(amount),
          currency: currency.trim().toUpperCase(),
          warnAtPercent: percentages(warnings),
          measure,
        }

  return (
    <div role="group" aria-labelledby={labelledBy} className="grid gap-4">
      <input type="hidden" name={name} value={JSON.stringify(budget)} />
      <div className="grid gap-3 sm:grid-cols-3">
        <div>
          <Label htmlFor={`${id}-amount`}>Amount per month</Label>
          <Input
            id={`${id}-amount`}
            type="number"
            min="0.01"
            step="any"
            placeholder="No budget"
            disabled={disabled}
            value={amount}
            onChange={(event) => setAmount(event.target.value)}
          />
        </div>
        <div>
          <Label htmlFor={`${id}-currency`}>Currency</Label>
          <Input
            id={`${id}-currency`}
            pattern="[A-Za-z]{3}"
            maxLength={3}
            title="Three letters, such as USD"
            required
            disabled={disabled}
            value={currency}
            onChange={(event) => setCurrency(event.target.value)}
          />
        </div>
        <div>
          <Label htmlFor={`${id}-warnings`}>Warn at (%)</Label>
          <Input
            id={`${id}-warnings`}
            inputMode="numeric"
            pattern="[0-9 ,%]*"
            title="Percentages, such as 80, 100"
            disabled={disabled}
            value={warnings}
            onChange={(event) => setWarnings(event.target.value)}
          />
        </div>
      </div>
      <RadioGroup
        aria-label="What the budget counts"
        value={measure}
        disabled={disabled}
        onValueChange={(next) => setMeasure(next as UsageBudget['measure'])}
        className="gap-3"
      >
        {MEASURES.map(([key, { label, description }]) => (
          <Label key={key} className="mb-0 cursor-pointer items-start gap-3">
            <RadioGroupItem value={key} />
            <span>
              <span className="text-fg mb-1 block">{label}</span>
              <span className="text-caption text-fg-muted block font-normal">
                {description}
              </span>
            </span>
          </Label>
        ))}
      </RadioGroup>
    </div>
  )
}
