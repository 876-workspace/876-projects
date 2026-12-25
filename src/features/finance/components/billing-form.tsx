'use client'

import type { BillingMethod, ProjectBilling } from '@876/projects'
import { useRouter } from 'next/navigation'
import { useState, type FormEvent } from 'react'

import { financeClient } from '@/lib/client/finance'
import {
  formatMinorForInput,
  fractionDigitsForCurrency,
  parseDecimalToMinor,
} from '../money-input.js'
import { Callout } from '@/design-system/data/callout'
import { FormRow } from '@/design-system/forms/form-row'
import { NativeSelect } from '@/design-system/forms/native-select'
import { Input } from '@/design-system/forms/input'
import { Button } from '@/design-system/primitives/button'
import { useUnsavedChanges } from '@/design-system/adaptive/form/use-unsaved-changes'

const METHODS: BillingMethod[] = [
  'non-billable',
  'fixed-fee',
  'time-and-materials',
  'hourly',
  'goal-based',
]

export function BillingForm({
  projectId,
  billing,
}: {
  projectId: string
  billing: ProjectBilling | null
}) {
  const unsaved = useUnsavedChanges()
  const router = useRouter()
  const [method, setMethod] = useState<BillingMethod>(
    billing?.billingMethod ?? 'non-billable'
  )
  const [currency, setCurrency] = useState(billing?.currency ?? 'USD')
  const [customerId, setCustomerId] = useState(billing?.billingCustomerId ?? '')
  const [fixedFee, setFixedFee] = useState(
    formatMinorForInput(
      billing?.fixedFeeAmount,
      fractionDigitsForCurrency(billing?.currency ?? 'USD')
    )
  )
  const [pending, setPending] = useState(false)
  const [error, setError] = useState<{ code?: string; message: string } | null>(
    null
  )

  async function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (pending) return

    const code = currency.trim().toUpperCase()
    if (!/^[A-Z]{3}$/.test(code)) {
      setError({
        code: 'projects/billing-invalid-currency',
        message: 'Enter a three-letter currency code.',
      })
      return
    }

    let fixedFeeAmount: number | null = null
    if (method === 'fixed-fee' && fixedFee.trim() !== '') {
      const parsed = parseDecimalToMinor(
        fixedFee,
        fractionDigitsForCurrency(code)
      )
      if (parsed === null) {
        setError({
          code: 'projects/billing-invalid-amount',
          message: 'Enter a valid fixed fee amount.',
        })
        return
      }
      fixedFeeAmount = parsed
    }

    setPending(true)
    setError(null)
    const result = await financeClient.putBilling(projectId, {
      billingMethod: method,
      currency: code,
      billingCustomerId: customerId.trim() === '' ? null : customerId.trim(),
      fixedFeeAmount,
    })
    setPending(false)

    if (result.error || !result.data) {
      setError(
        result.error ?? {
          code: 'projects/billing-save-failed',
          message: 'Billing settings could not be saved.',
        }
      )
      return
    }

    unsaved.markClean()
    router.push(
      `/projects/${encodeURIComponent(result.data.projectId)}/finance`
    )
  }

  return (
    <form
      {...unsaved.formProps}
      onSubmit={onSubmit}
      className="max-w-3xl space-y-5"
      aria-label="Edit billing"
    >
      {unsaved.prompt}
      {error ? (
        <Callout
          tone="negative"
          role="alert"
          label="Billing settings could not be saved"
        >
          {error.message}
        </Callout>
      ) : null}

      <FormRow label="Method" htmlFor="billing-method" required>
        <NativeSelect
          id="billing-method"
          value={method}
          onChange={(event) => setMethod(event.target.value as BillingMethod)}
          className="w-full"
        >
          {METHODS.map((value) => (
            <option key={value} value={value}>
              {value}
            </option>
          ))}
        </NativeSelect>
      </FormRow>

      <FormRow label="Currency" htmlFor="billing-currency" required>
        <Input
          id="billing-currency"
          value={currency}
          onChange={(event) => setCurrency(event.target.value)}
          placeholder="USD"
          maxLength={3}
        />
      </FormRow>

      <FormRow label="Billing customer" htmlFor="billing-customer">
        <Input
          id="billing-customer"
          value={customerId}
          onChange={(event) => setCustomerId(event.target.value)}
          placeholder="Customer id"
        />
      </FormRow>

      {method === 'fixed-fee' ? (
        <FormRow label="Fixed fee" htmlFor="billing-fixed-fee">
          <Input
            id="billing-fixed-fee"
            value={fixedFee}
            onChange={(event) => setFixedFee(event.target.value)}
            placeholder="0.00"
            inputMode="decimal"
          />
        </FormRow>
      ) : null}

      <div className="flex justify-end gap-2 pt-2">
        <Button
          type="button"
          variant="secondary"
          onClick={() => unsaved.requestLeave(() => router.back())}
          disabled={pending}
        >
          Cancel
        </Button>
        <Button type="submit" loading={pending}>
          Save
        </Button>
      </div>
    </form>
  )
}
