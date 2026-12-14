'use client'

import { useState, type FormEvent } from 'react'
import {
  workspaceExportPolicySchema,
  type WorkspaceExportPolicy,
} from '@876/projects/contracts'
import { FormRow } from '@/design-system/forms/form-row'
import { NativeSelect } from '@/design-system/forms/native-select'
import { Button } from '@/design-system/primitives/button'
import { request } from '@/lib/client/request'

export function ExportPolicyForm({
  initial,
}: {
  initial: WorkspaceExportPolicy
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
      const result = await request<{ policy: WorkspaceExportPolicy }>(
        '/api/export-policy',
        {
          method: 'PUT',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify({ policy: selected }),
        }
      )
      if (result.error || !result.data) {
        setError(
          result.error?.message ?? 'The export policy could not be saved.'
        )
        return
      }
      setSaved(result.data.policy)
      setNotice('Export policy saved.')
    } catch {
      setError('The export policy could not be saved.')
    } finally {
      setBusy(false)
    }
  }
  return (
    <form
      onSubmit={submit}
      className="max-w-lg space-y-4"
      aria-label="Workspace export policy"
    >
      <FormRow label="Who can export" htmlFor="workspace-export-policy">
        <NativeSelect
          id="workspace-export-policy"
          value={selected}
          onChange={(event) => {
            const policy = workspaceExportPolicySchema.safeParse(
              event.target.value
            )
            if (policy.success) setSelected(policy.data)
          }}
        >
          <option value="existing-access">
            People and integrations with existing access
          </option>
          <option value="admins-only">Signed-in workspace admins only</option>
          <option value="disabled">No one</option>
        </NativeSelect>
      </FormRow>
      <p className="text-fg-muted text-caption">
        This covers Work item, time, report, import reconciliation and Plan
        exports. It doesn’t change who can read records or download their
        original attachments.
      </p>
      {error && <p role="alert">{error}</p>}
      {notice && <p role="status">{notice}</p>}
      <Button type="submit" disabled={busy || selected === saved}>
        {busy ? 'Saving…' : 'Save export policy'}
      </Button>
    </form>
  )
}
