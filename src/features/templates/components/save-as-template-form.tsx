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

function keyFromName(value: string) {
  return value
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '')
}

export function SaveAsTemplateForm({
  project,
}: {
  project: { id: string; name: string }
}) {
  const router = useRouter()
  const [key, setKey] = useState('')
  const [name, setName] = useState(project.name)
  const [description, setDescription] = useState('')
  const [pending, setPending] = useState(false)
  const [error, setError] = useState<ClientAppError | null>(null)

  const resolvedKey = keyFromName(key)

  async function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (!resolvedKey || !name.trim() || pending) return

    setPending(true)
    setError(null)
    const result = await templatesClient.saveAsTemplate(project.id, {
      key: resolvedKey,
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
      aria-label="Save as template"
    >
      {error ? (
        <ProjectsNotice
          title="The template could not be saved"
          description={error.message}
        />
      ) : null}

      <ProjectsCard className="flex flex-col gap-5">
        <ProjectsSectionHeading title="Save as template" />
        <div className="text-small flex flex-col gap-1">
          <p className="text-fg font-medium">Template contents</p>
          <p className="text-fg-muted">
            Goals, task lists, work items, dependencies, and budget
            defaults are captured with dates as offsets in days. Members, time
            entries, and comments are never captured.
          </p>
        </div>

        <ProjectsFormRow
          label="Key"
          htmlFor="template-key"
          required
          hint="Lowercase letters, numbers, and dashes — unique across templates."
        >
          <ProjectsInput
            id="template-key"
            value={key}
            onChange={(event) => setKey(event.target.value)}
            placeholder={keyFromName(name)}
            autoFocus
          />
        </ProjectsFormRow>

        <ProjectsFormRow label="Name" htmlFor="template-name" required>
          <ProjectsInput
            id="template-name"
            value={name}
            onChange={(event) => setName(event.target.value)}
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
          <ProjectsButton
            type="submit"
            disabled={!resolvedKey || !name.trim() || pending}
          >
            {pending ? 'Saving…' : 'Save'}
          </ProjectsButton>
        </div>
      </ProjectsCard>
    </form>
  )
}
