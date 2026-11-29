'use client'

import type { ClientAppError } from '@876/projects/shared/core/client/index'
import { ProjectsFormRow } from '@/design-system/forms/projects-form-row'
import { ProjectsButton } from '@/design-system/primitives/projects-button'
import { ProjectsInput } from '@/design-system/primitives/projects-input'
import { ProjectsTextarea } from '@/design-system/primitives/projects-textarea'
import { ProjectsNotice } from '@/design-system/surfaces/projects-notice'
import { useRouter } from 'next/navigation'
import { useState, type FormEvent } from 'react'

import type { ClientResult } from '@/types/client'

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

    router.push(redirectTo(result.data))
    router.refresh()
  }

  return (
    <form onSubmit={onSubmit} className="flex max-w-2xl flex-col gap-4">
      {error ? (
        <ProjectsNotice title="Not created" description={error.message} />
      ) : null}

      <ProjectsFormRow label={nameLabel} htmlFor="name" required hint={hint}>
        <ProjectsInput
          id="name"
          name="name"
          value={name}
          onChange={(event) => setName(event.target.value)}
          placeholder={namePlaceholder}
          autoFocus
        />
      </ProjectsFormRow>

      {leadTeams.length > 0 ? (
        <ProjectsFormRow label="Lead Team" htmlFor="leadTeamId" required>
          <select
            id="leadTeamId"
            name="leadTeamId"
            required
            value={leadTeamId}
            onChange={(event) => setLeadTeamId(event.target.value)}
            className="border-line bg-surface text-fg rounded-control min-h-9 w-full border px-3 text-small"
          >
            <option value="">Choose a lead Team</option>
            {leadTeams.map((team) => (
              <option key={team.id} value={team.id}>
                {team.name} ({team.key})
              </option>
            ))}
          </select>
        </ProjectsFormRow>
      ) : null}

      <ProjectsFormRow label="Description" htmlFor="description">
        <ProjectsTextarea
          id="description"
          name="description"
          value={description}
          onChange={(event) => setDescription(event.target.value)}
          rows={4}
        />
      </ProjectsFormRow>

      <div className="flex justify-end gap-2">
        <ProjectsButton
          type="button"
          variant="secondary"
          onClick={() => router.back()}
        >
          Cancel
        </ProjectsButton>
        <ProjectsButton type="submit" disabled={!name.trim() || pending}>
          {pending ? 'Creating…' : 'Create'}
        </ProjectsButton>
      </div>
    </form>
  )
}
