'use client'

import { useState, type FormEvent } from 'react'
import {
  dependencyOrderPolicySchema,
  type DependencyOrderPolicy,
} from '@876/projects/contracts'
import { FormRow } from '@/design-system/forms/form-row'
import { NativeSelect } from '@/design-system/forms/native-select'
import { Button } from '@/design-system/primitives/button'
import { request } from '@/lib/client/request'

const FAILED = 'The dependency order setting could not be saved.'

export function DependencyOrderPolicyForm({
  initial,
}: {
  initial: DependencyOrderPolicy
}) {
  const [selected, setSelected] = useState(initial)
  const [saved, setSaved] = useState(initial)
  const [busy, setBusy] = useState(false)
  const [notice, setNotice] = useState('')
  const [error, setError] = useState('')
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (busy || saved === selected) return
    setBusy(true)
    setNotice('')
    setError('')
    try {
      const result = await request<{ policy: DependencyOrderPolicy }>(
        '/api/dependency-order-policy',
        {
          method: 'PUT',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify({ policy: selected }),
        }
      )
      if (result.error || !result.data) {
        setError(result.error?.message ?? FAILED)
        return
      }
      setSaved(result.data.policy)
      setNotice('Dependency order setting saved.')
    } catch {
      setError(FAILED)
    } finally {
      setBusy(false)
    }
  }
  return (
    <form
      onSubmit={submit}
      className="max-w-lg space-y-4"
      aria-label="Dependency order"
    >
      <FormRow
        label="When work is out of dependency order"
        htmlFor="dependency-order-policy"
      >
        <NativeSelect
          id="dependency-order-policy"
          value={selected}
          onChange={(event) => {
            const policy = dependencyOrderPolicySchema.safeParse(
              event.target.value
            )
            if (policy.success) setSelected(policy.data)
          }}
        >
          <option value="warn">Warn and ask to confirm</option>
          <option value="block">Don’t allow the status change</option>
        </NativeSelect>
      </FormRow>
      <p className="text-fg-muted text-caption">
        This applies to all four dependency types, in the app, the API and
        agents. Delivery automation that moves Work items on its own isn’t
        stopped.
      </p>
      {error && <p role="alert">{error}</p>}
      {notice && <p role="status">{notice}</p>}
      <Button type="submit" disabled={busy || selected === saved}>
        {busy ? 'Saving…' : 'Save dependency order setting'}
      </Button>
    </form>
  )
}
