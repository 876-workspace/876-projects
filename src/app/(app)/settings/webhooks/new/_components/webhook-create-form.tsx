'use client'

import type { ClientAppError } from '@876/projects/shared/core/client/index'
import { useRouter } from 'next/navigation'
import { useState, type FormEvent } from 'react'

import { webhookEndpointsClient } from '@/lib/client'
import { ProjectsButton } from '@/design-system/primitives/projects-button'
import { ProjectsCard } from '@/design-system/primitives/projects-card'
import { ProjectsFieldLabel } from '@/design-system/primitives/projects-field-label'
import { ProjectsInput } from '@/design-system/primitives/projects-input'
import { ProjectsSectionHeading } from '@/design-system/primitives/projects-section-heading'
import { ProjectsNotice } from '@/design-system/surfaces/projects-notice'
import { ProjectsWebhookEventPicker } from '../../_components/webhook-event-picker.js'

type Props = {
  eventOptions: readonly string[]
}

export function WebhookCreateForm({ eventOptions }: Props) {
  const router = useRouter()
  const [pending, setPending] = useState(false)
  const [error, setError] = useState<ClientAppError | null>(null)

  async function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (pending) return
    const form = new FormData(event.currentTarget)
    const url = String(form.get('url') ?? '').trim()
    const eventTypes = form.getAll('eventTypes').map(String)
    const enabled = form.get('enabled') === 'on'
    if (!url.startsWith('https://') || eventTypes.length === 0) {
      setError({
        code: 'projects/invalid-webhook-endpoint',
        message: 'Enter an https URL and choose at least one event type.',
      })
      return
    }
    setPending(true)
    setError(null)
    const result = await webhookEndpointsClient.create({
      url,
      eventTypes,
      enabled,
    })
    setPending(false)
    if (result.error || !result.data) {
      setError({
        code: result.error?.code ?? 'projects/webhook-create-failed',
        message: result.error?.message ?? 'The endpoint could not be created.',
      })
      return
    }
    router.push('/settings/webhooks')
    router.refresh()
  }

  return (
    <form onSubmit={onSubmit} className="flex flex-col gap-4">
      {error ? (
        <ProjectsNotice
          title="Endpoint not created"
          description={error.message}
        />
      ) : null}
      <ProjectsCard>
        <ProjectsSectionHeading title="Endpoint" />
        <div>
          <ProjectsFieldLabel htmlFor="webhook-endpoint-url">
            URL
          </ProjectsFieldLabel>
          <ProjectsInput
            id="webhook-endpoint-url"
            name="url"
            inputMode="url"
            placeholder="https://hooks.example.com/projects"
            autoComplete="off"
          />
        </div>
        <ProjectsWebhookEventPicker options={eventOptions} />
        <label
          htmlFor="webhook-endpoint-enabled"
          className="text-fg text-caption flex w-fit cursor-pointer items-center gap-2 font-medium"
        >
          <input
            id="webhook-endpoint-enabled"
            name="enabled"
            type="checkbox"
            defaultChecked
            className="border-line-strong accent-primary size-4 cursor-pointer rounded"
          />
          Enabled
        </label>
        <div className="flex items-center gap-2">
          <ProjectsButton type="submit" disabled={pending}>
            {pending ? 'Creating…' : 'Create endpoint'}
          </ProjectsButton>
          <ProjectsButton variant="secondary" href="/settings/webhooks">
            Cancel
          </ProjectsButton>
        </div>
      </ProjectsCard>
    </form>
  )
}
