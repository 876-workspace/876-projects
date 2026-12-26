import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it } from 'vitest'
import { usageBudgetSchema } from '@876/projects/preferences'
import { UsageBudgetFields } from './usage-budget-fields.js'

afterEach(cleanup)

function setup(value: unknown) {
  const { container } = render(
    <UsageBudgetFields
      name="value"
      value={value}
      labelledBy="budget"
      disabled={false}
    />
  )
  const input = container.querySelector<HTMLInputElement>(
    'input[name="value"]'
  )!
  return () => JSON.parse(input.value) as unknown
}

describe('UsageBudgetFields', () => {
  it('saves a value that the API accepts, and no budget without an amount', () => {
    const saved = setup(null)
    expect(saved()).toBeNull()

    fireEvent.change(screen.getByLabelText('Amount per month'), {
      target: { value: '200' },
    })
    fireEvent.change(screen.getByLabelText('Currency'), {
      target: { value: 'eur' },
    })
    fireEvent.change(screen.getByLabelText('Warn at (%)'), {
      target: { value: '50%, 80' },
    })
    fireEvent.click(screen.getByRole('radio', { name: /^API-price value/ }))
    expect(usageBudgetSchema.parse(saved())).toEqual({
      period: 'month',
      amount: 200,
      currency: 'EUR',
      warnAtPercent: [50, 80],
      measure: 'api-value',
    })
  })

  it('keeps a stored budget as it is', () => {
    const budget = {
      period: 'month',
      amount: 12.5,
      currency: 'USD',
      warnAtPercent: [90],
      measure: 'cash',
    }
    expect(setup(budget)()).toEqual(budget)
  })
})
