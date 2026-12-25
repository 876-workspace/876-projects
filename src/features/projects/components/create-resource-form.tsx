'use client'

import type { ClientAppError } from '@876/projects/shared/core/client/index'
import { useRouter } from 'next/navigation'
import { useState, type FormEvent } from 'react'

import type { ClientResult } from '@/types/client'
import { Callout } from '@/design-system/data/callout'
import { FormRow } from '@/design-system/forms/form-row'
import { Input } from '@/design-system/forms/input'
import { Textarea } from '@/design-system/forms/textarea'
import { Button } from '@/design-system/primitives/button'
import { EntitySelect } from '@/design-system/adaptive/pickers/entity-select'
import { useUnsavedChanges } from '@/design-system/adaptive/form/use-unsaved-changes'

type CreatedResource = { id: string }
type TeamOption = { id: string; name: string; key: string }

export type CreateResourceFormProps = {
  /** Label for the single required field, e.g. "Name" or "Title". */
  nameLabel: string
  namePlaceholder: string
  /** Where to go once the resource exists. */
  redirectTo: (created: CreatedResource) => string
  submit: (params: {
    name: string
    description: string | null
    leadTeamId?: string
  }) => Promise<ClientResult<CreatedResource>>
  leadTeams?: readonly TeamOption[]
  hint?: string
}

/**
 * One create form for the three resources whose create step is a name and an
 * optional description. A second near-identical form per resource would drift;
 * when one of them grows fields the others do not have, give it its own form
 * rather than adding a mode to this one.
 */
export function CreateResourceForm({
  nameLabel,
  namePlaceholder,
  redirectTo,
  submit,
  hint,
  leadTeams = [],
}: CreateResourceFormProps) {
  const unsaved = useUnsavedChanges()
  const router = useRouter()
  const [name, setName] = useState('')
  const [description, setDescription] = useState('')
  const [leadTeamId, setLeadTeamId] = useState('')
  const [pending, setPending] = useState(false)
  const [error, setError] = useState<ClientAppError | null>(null)

  async function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (!name.trim() || pending) return

    setPending(true)
    setError(null)
    const result = await submit({
      name: name.trim(),
      description: description.trim() || null,
      ...(leadTeamId ? { leadTeamId } : {}),
    })
    setPending(false)

    if (result.error || !result.data) {
      setError({
        code: result.error?.code ?? 'projects/create-failed',
        message: result.error?.message ?? 'Something went wrong.',
      })
      return
    }

    unsaved.markClean()
    router.push(redirectTo(result.data))
    router.refresh()
  }

  return (
    <form
      {...unsaved.formProps}
      onSubmit={onSubmit}
      className="flex max-w-2xl flex-col gap-4"
    >
      {unsaved.prompt}
      {error ? (
        <Callout tone="negative" role="alert" label="Not created">
          {error.message}
        </Callout>
      ) : null}

      <FormRow label={nameLabel} htmlFor="name" required hint={hint}>
        <Input
          id="name"
          name="name"
          value={name}
          onChange={(event) => setName(event.target.value)}
          placeholder={namePlaceholder}
          autoFocus
        />
      </FormRow>

      {leadTeams.length > 0 ? (
        <FormRow label="Lead Team" htmlFor="leadTeamId" required>
          <EntitySelect
            kind="team"
            id="leadTeamId"
            name="leadTeamId"
            required
            value={leadTeamId}
            onValueChange={(next) => setLeadTeamId(next)}
            options={leadTeams.map((item) => ({
              value: item.id,
              name: `${item.name} (${item.key})`,
            }))}
            placeholder="Choose a lead Team"
          />
        </FormRow>
      ) : null}

      <FormRow label="Description" htmlFor="description">
        <Textarea
          id="description"
          name="description"
          value={description}
          onChange={(event) => setDescription(event.target.value)}
          rows={4}
        />
      </FormRow>

      <div className="flex justify-end gap-2">
        <Button
          type="button"
          variant="secondary"
          onClick={() => unsaved.requestLeave(() => router.back())}
        >
          Cancel
        </Button>
        <Button type="submit" loading={pending} disabled={!name.trim()}>
          Create
        </Button>
      </div>
    </form>
  )
}
