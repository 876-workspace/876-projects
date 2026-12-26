'use client'

import Link from 'next/link'
import { useState, type FormEvent } from 'react'
import {
  customModuleFormConfigInputSchema,
  type CustomModuleForm,
} from '@876/projects/contracts'
import { FormRow } from '@/design-system/forms/form-row'
import { Input } from '@/design-system/forms/input'
import { Textarea } from '@/design-system/forms/textarea'
import { Button } from '@/design-system/primitives/button'
import { request } from '@/lib/client/request'
import { useUnsavedChanges } from '@/design-system/adaptive/form/use-unsaved-changes'

export function CustomIntakeSettings({
  moduleId,
  initial,
}: {
  moduleId: string
  initial: CustomModuleForm['form'] | null
}) {
  const unsaved = useUnsavedChanges()
  const [heading, setHeading] = useState(initial?.heading ?? '')
  const [instructions, setInstructions] = useState(initial?.instructions ?? '')
  const [enabled, setEnabled] = useState(initial?.enabled ?? false)
  const [published, setPublished] = useState(initial?.enabled ?? false)
  const [busy, setBusy] = useState(false)
  const [message, setMessage] = useState('')
  const [error, setError] = useState('')
  const path = `/forms/custom/${encodeURIComponent(moduleId)}`
  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (busy) return
    setError('')
    setMessage('')
    const body = customModuleFormConfigInputSchema.safeParse({
      enabled,
      heading,
      instructions: instructions.trim() || null,
    })
    if (!body.success) {
      setError('Enter a form heading and valid instructions.')
      return
    }
    setBusy(true)
    try {
      const result = await request<{ form: CustomModuleForm['form'] }>(
        `/api/custom-modules/${encodeURIComponent(moduleId)}/intake-form/settings`,
        {
          method: 'PUT',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify(body.data),
        }
      )
      if (result.error || !result.data) {
        setError(result.error?.message ?? 'Form settings could not be saved.')
        return
      }
      unsaved.markClean()
      setPublished(result.data.form.enabled)
      setMessage(
        result.data.form.enabled
          ? 'Form enabled.'
          : 'Form closed to new responses.'
      )
    } catch {
      setError('Form settings could not be saved.')
    } finally {
      setBusy(false)
    }
  }
  async function copy() {
    setError('')
    try {
      await navigator.clipboard.writeText(
        new URL(path, window.location.origin).href
      )
      setMessage('Form link copied.')
    } catch {
      setError('Copy the form link from the page address.')
    }
  }
  return (
    <form
      {...unsaved.formProps}
      className="max-w-xl space-y-5"
      onSubmit={save}
      aria-label="Record intake settings"
    >
      {unsaved.prompt}
      <FormRow label="Form heading" htmlFor="record-intake-heading">
        <Input
          id="record-intake-heading"
          required
          value={heading}
          maxLength={160}
          onChange={(e) => setHeading(e.target.value)}
        />
      </FormRow>
      <FormRow label="Instructions" htmlFor="record-intake-help">
        <Textarea
          id="record-intake-help"
          value={instructions}
          maxLength={1500}
          onChange={(e) => setInstructions(e.target.value)}
        />
      </FormRow>
      <label className="flex items-center gap-2">
        <input
          type="checkbox"
          checked={enabled}
          onChange={(e) => setEnabled(e.target.checked)}
        />{' '}
        Accept responses
      </label>
      <p className="text-fg-muted text-caption">
        Only signed-in people who can create records in this collection can use
        the link. Closing the form keeps existing responses.
      </p>
      <div className="flex flex-wrap items-center gap-3">
        <Button type="submit" loading={busy}>
          Save form settings
        </Button>
        {published && (
          <>
            <Link href={path} className="text-accent-fg underline">
              Open form
            </Link>
            <Button type="button" variant="outline" onClick={copy}>
              Copy form link
            </Button>
          </>
        )}
      </div>
      {message && <p role="status">{message}</p>}
      {error && <p role="alert">{error}</p>}
    </form>
  )
}
