'use client'

import type { ClientAppError } from '@876/projects/shared/core/client/index'
import { useState, type FormEvent } from 'react'

import { integrationClientsClient } from '@/lib/client'
import { ProjectsButton } from '@/design-system/primitives/projects-button'
import { ProjectsCard } from '@/design-system/primitives/projects-card'
import { ProjectsFieldLabel } from '@/design-system/primitives/projects-field-label'
import { ProjectsInput } from '@/design-system/primitives/projects-input'
import { ProjectsSectionHeading } from '@/design-system/primitives/projects-section-heading'
import { ProjectsNotice } from '@/design-system/surfaces/projects-notice'
import { ProjectsOneTimeSecret } from '../../../_components/one-time-secret.js'

import { ProjectsIntegrationScopePicker } from './integration-scope-picker.js'

export function IntegrationCreateForm() {
  const [pending, setPending] = useState(false)
  const [error, setError] = useState<ClientAppError | null>(null)
  const [secret, setSecret] = useState<string | null>(null)
  const [clientName, setClientName] = useState<string | null>(null)

  async function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (pending || secret) return
    const form = new FormData(event.currentTarget)
    const name = String(form.get('name') ?? '').trim()
    const scopes = form.getAll('scopes').map(String)
    if (name === '' || scopes.length === 0) {
      setError({
        code: 'projects/invalid-integration-client',
        message: 'Give the client a name and choose at least one scope.',
      })
      return
    }
    setPending(true)
    setError(null)
    const result = await integrationClientsClient.create({ name, scopes })
    setPending(false)
    if (result.error || !result.data) {
      setError({
        code: result.error?.code ?? 'projects/integration-create-failed',
        message: result.error?.message ?? 'The client could not be created.',
      })
      return
    }
    setClientName(result.data.client.name)
    setSecret(result.data.secret)
  }

  if (secret !== null) {
    return (
      <div className="flex flex-col gap-4">
        <p role="status" className="text-fg text-small">
          {clientName === null ? 'Client created.' : `“${clientName}” created.`}{' '}
          Copy the secret now — it will not be shown again.
        </p>
        <ProjectsOneTimeSecret secret={secret} />
        <div>
          <ProjectsButton variant="secondary" href="/settings/integrations">
            Back to integrations
          </ProjectsButton>
        </div>
      </div>
    )
  }

  return (
    <form onSubmit={onSubmit} className="flex flex-col gap-4">
      {error ? (
        <ProjectsNotice
          title="Client not created"
          description={error.message}
        />
      ) : null}
      <ProjectsCard className="flex flex-col gap-4">
        <ProjectsSectionHeading title="Client" />
        <div>
          <ProjectsFieldLabel htmlFor="integration-client-name">
            Name
          </ProjectsFieldLabel>
          <ProjectsInput
            id="integration-client-name"
            name="name"
            maxLength={120}
            placeholder="CI sync"
            autoComplete="off"
          />
        </div>
        <ProjectsIntegrationScopePicker />
        <div className="flex items-center gap-2">
          <ProjectsButton type="submit" disabled={pending}>
            {pending ? 'Creating…' : 'Create client'}
          </ProjectsButton>
          <ProjectsButton variant="secondary" href="/settings/integrations">
            Cancel
          </ProjectsButton>
        </div>
      </ProjectsCard>
    </form>
  )
}
