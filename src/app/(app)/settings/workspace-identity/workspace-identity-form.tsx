'use client'

import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { useState, type FormEvent } from 'react'
import {
  workspaceIdentitySchema,
  workspaceIconSchema,
  type WorkspaceIdentity,
} from '@876/projects/contracts'
import { WorkspaceIcon } from '@/components/shell/workspace-icon'
import { Button } from '@/design-system/primitives/button'
import { FormRow } from '@/design-system/forms/form-row'
import { Input } from '@/design-system/forms/input'
import { NativeSelect } from '@/design-system/forms/native-select'
import { request } from '@/lib/client/request'
import { useUnsavedChanges } from '@/design-system/adaptive/form/use-unsaved-changes'

export function WorkspaceIdentityForm({
  initial,
  defaultName,
}: {
  initial: WorkspaceIdentity | null
  defaultName: string
}) {
  const unsaved = useUnsavedChanges()
  const router = useRouter()
  const [value, setValue] = useState<WorkspaceIdentity>(
    initial ?? {
      name: defaultName,
      icon: 'initials',
      urlKey: '',
    }
  )
  const [saved, setSaved] = useState(initial)
  const [busy, setBusy] = useState(false)
  const [message, setMessage] = useState('')
  const [error, setError] = useState('')
  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (busy) return
    setMessage('')
    setError('')
    const parsed = workspaceIdentitySchema.safeParse(value)
    if (!parsed.success) {
      setError(
        'Enter a name (1–100 characters) and a URL key (3–48 letters, numbers or hyphens). Reserved keys aren’t allowed.'
      )
      return
    }
    setBusy(true)
    try {
      const result = await request<{ identity: WorkspaceIdentity }>(
        '/api/workspace-identity',
        {
          method: 'PUT',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify(parsed.data),
        }
      )
      if (result.error || !result.data) {
        setError(
          result.error?.message ?? 'Workspace identity could not be saved.'
        )
        return
      }
      setValue(result.data.identity)
      setSaved(result.data.identity)
      setMessage('Workspace identity saved.')
      unsaved.markClean()
      router.refresh()
    } catch {
      setError('Workspace identity could not be saved.')
    } finally {
      setBusy(false)
    }
  }
  return (
    <form
      {...unsaved.formProps}
      onSubmit={save}
      className="max-w-lg space-y-5"
      aria-label="Workspace identity"
    >
      {unsaved.prompt}
      <FormRow label="Workspace name" htmlFor="workspace-display-name">
        <Input
          id="workspace-display-name"
          value={value.name}
          maxLength={100}
          required
          onChange={(e) => setValue({ ...value, name: e.target.value })}
        />
      </FormRow>
      <FormRow label="Workspace icon" htmlFor="workspace-display-icon">
        <NativeSelect
          id="workspace-display-icon"
          value={value.icon}
          onChange={(e) => {
            const icon = workspaceIconSchema.safeParse(e.target.value)
            if (icon.success) setValue({ ...value, icon: icon.data })
          }}
        >
          <option value="initials">Initials</option>
          <option value="grid">Grid</option>
          <option value="star">Star</option>
          <option value="sparkles">Sparkles</option>
        </NativeSelect>
        <WorkspaceIcon
          icon={value.icon}
          name={value.name}
          className="mt-2 block size-4"
        />
      </FormRow>
      <FormRow label="Workspace URL key" htmlFor="workspace-url-key">
        <Input
          id="workspace-url-key"
          value={value.urlKey}
          maxLength={48}
          required
          aria-describedby="workspace-url-help"
          autoCapitalize="none"
          spellCheck={false}
          onChange={(e) => setValue({ ...value, urlKey: e.target.value })}
        />
        <p id="workspace-url-help" className="text-fg-muted text-caption">
          Old Projects entry links redirect to the latest key. This won’t rename
          your 876 organization or change public changelog URLs.
        </p>
        {saved && (
          <Link
            href={`/w/${saved.urlKey}`}
            className="text-accent-fg underline"
          >
            /w/{saved.urlKey}
          </Link>
        )}
      </FormRow>
      {error && <p role="alert">{error}</p>}
      {message && <p role="status">{message}</p>}
      <Button type="submit" loading={busy}>
        Save workspace identity
      </Button>
    </form>
  )
}
