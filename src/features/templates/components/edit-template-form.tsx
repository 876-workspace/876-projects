'use client'

import type { ClientAppError } from '@876/projects/shared/core/client/index'
import { useRouter } from 'next/navigation'
import { useState, type FormEvent } from 'react'

import { templatesClient } from '@/lib/client/templates'
import { ProjectsFormRow } from '@/design-system/forms/projects-form-row'
import { ProjectsButton } from '@/design-system/primitives/projects-button'
import { ProjectsCard } from '@/design-system/primitives/projects-card'
import { ProjectsInput } from '@/design-system/primitives/projects-input'
import { ProjectsSectionHeading } from '@/design-system/primitives/projects-section-heading'
import { ProjectsTextarea } from '@/design-system/primitives/projects-textarea'
import { ProjectsNotice } from '@/design-system/surfaces/projects-notice'

export type EditTemplateTarget = {
  id: string
  name: string
  description: string | null
}

export function EditTemplateForm({
  template,
}: {
  template: EditTemplateTarget
}) {
  const router = useRouter()
  const [name, setName] = useState(template.name)
  const [description, setDescription] = useState(template.description ?? '')
  const [pending, setPending] = useState(false)
  const [error, setError] = useState<ClientAppError | null>(null)

  async function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (!name.trim() || pending) return

    setPending(true)
    setError(null)
    const result = await templatesClient.update(template.id, {
      name: name.trim(),
      description: description.trim() || null,
    })
    setPending(false)

    if (result.error || !result.data) {
      setError(
        result.error ?? {
          code: 'projects/template-save-failed',
          message: 'The template could not be saved.',
        }
      )
      return
    }

    router.push(`/settings/templates/${encodeURIComponent(result.data.id)}`)
    router.refresh()
  }

  return (
    <form
      onSubmit={onSubmit}
      className="flex max-w-3xl flex-col gap-5"
      aria-label="Edit template"
    >
      {error ? (
        <ProjectsNotice
          title="The template could not be saved"
          description={error.message}
        />
      ) : null}

      <ProjectsCard className="flex flex-col gap-5">
        <ProjectsSectionHeading title="Edit template" />
        <ProjectsFormRow label="Name" htmlFor="template-name" required>
          <ProjectsInput
            id="template-name"
            value={name}
            onChange={(event) => setName(event.target.value)}
            autoFocus
          />
        </ProjectsFormRow>

        <ProjectsFormRow label="Description" htmlFor="template-description">
          <ProjectsTextarea
            id="template-description"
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
            disabled={pending}
          >
            Cancel
          </ProjectsButton>
          <ProjectsButton type="submit" disabled={!name.trim() || pending}>
            {pending ? 'Saving…' : 'Save'}
          </ProjectsButton>
        </div>
      </ProjectsCard>
    </form>
  )
}
