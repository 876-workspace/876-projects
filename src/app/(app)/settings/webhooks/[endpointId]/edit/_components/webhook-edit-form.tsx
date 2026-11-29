'use client'

import type { ClientAppError } from '@876/projects/shared/core/client/index'
import { useRouter } from 'next/navigation'
import { useState, type FormEvent } from 'react'

import { webhookEndpointsClient } from '@/lib/client'
import { generateWebhookSecret } from '@/lib/integration-mappers'
import { ProjectsButton } from '@/design-system/primitives/projects-button'
import { ProjectsCard } from '@/design-system/primitives/projects-card'
import { ProjectsFieldLabel } from '@/design-system/primitives/projects-field-label'
import { ProjectsInput } from '@/design-system/primitives/projects-input'
import { ProjectsSectionHeading } from '@/design-system/primitives/projects-section-heading'
import { ProjectsNotice } from '@/design-system/surfaces/projects-notice'
import { ProjectsOneTimeSecret } from '../../../../_components/one-time-secret.js'
import { ProjectsWebhookEventPicker } from '../../../_components/webhook-event-picker.js'

type Props = {
  endpointId: string
  initialUrl: string
  initialEventTypes: readonly string[]
  initialEnabled: boolean
  eventOptions: readonly string[]
}

export function WebhookEditForm({
  endpointId,
  initialUrl,
  initialEventTypes,
  initialEnabled,
  eventOptions,
}: Props) {
  const router = useRouter()
  const [pending, setPending] = useState(false)
  const [error, setError] = useState<ClientAppError | null>(null)
  const [saved, setSaved] = useState(false)
  const [rotatedSecret, setRotatedSecret] = useState<string | null>(null)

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
    setSaved(false)
    const result = await webhookEndpointsClient.update(endpointId, {
      url,
      eventTypes,
      enabled,
    })
    setPending(false)
    if (result.error || !result.data) {
      setError({
        code: result.error?.code ?? 'projects/webhook-update-failed',
        message: result.error?.message ?? 'The endpoint could not be updated.',
      })
      return
    }
    setSaved(true)
    router.refresh()
  }

  async function onRotate() {
    if (pending) return
    const secret = generateWebhookSecret()
    setPending(true)
    setError(null)
    setSaved(false)
    setRotatedSecret(null)
    const result = await webhookEndpointsClient.update(endpointId, { secret })
    setPending(false)
    if (result.error || !result.data) {
      setError({
        code: result.error?.code ?? 'projects/webhook-rotate-failed',
        message: result.error?.message ?? 'The secret could not be rotated.',
      })
      return
    }
    setRotatedSecret(secret)
    router.refresh()
  }

  return (
    <div className="flex flex-col gap-8">
      <form onSubmit={onSubmit} className="flex flex-col gap-4">
        {error ? (
          <ProjectsNotice
            title="Endpoint not updated"
            description={error.message}
          />
        ) : null}
        {saved ? (
          <p role="status" className="text-good text-small font-medium">
            Endpoint saved.
          </p>
        ) : null}
        <ProjectsCard>
          <ProjectsSectionHeading title="Endpoint" />
          <div>
            <ProjectsFieldLabel htmlFor="webhook-edit-url">
              URL
            </ProjectsFieldLabel>
            <ProjectsInput
              id="webhook-edit-url"
              name="url"
              inputMode="url"
              defaultValue={initialUrl}
              autoComplete="off"
            />
          </div>
          <ProjectsWebhookEventPicker
            options={eventOptions}
            defaultSelected={initialEventTypes}
          />
          <label
            htmlFor="webhook-edit-enabled"
            className="text-fg text-caption flex w-fit cursor-pointer items-center gap-2 font-medium"
          >
            <input
              id="webhook-edit-enabled"
              name="enabled"
              type="checkbox"
              defaultChecked={initialEnabled}
              className="border-line-strong accent-primary size-4 cursor-pointer rounded"
            />
            Enabled
          </label>
          <div className="flex items-center gap-2">
            <ProjectsButton type="submit" disabled={pending}>
              {pending ? 'Saving…' : 'Save endpoint'}
            </ProjectsButton>
            <ProjectsButton
              variant="secondary"
              href={`/settings/webhooks/${encodeURIComponent(endpointId)}`}
            >
              Cancel
            </ProjectsButton>
          </div>
        </ProjectsCard>
      </form>
      <ProjectsCard className="flex flex-col gap-3">
        <ProjectsSectionHeading title="Signing secret" />
        <p className="text-fg-muted text-small">
          Rotation replaces the signing secret immediately. The new value is
          shown once — update the receiver before rotating.
        </p>
        <div>
          <ProjectsButton
            type="button"
            variant="secondary"
            disabled={pending}
            onClick={() => void onRotate()}
          >
            {pending ? 'Rotating…' : 'Rotate secret'}
          </ProjectsButton>
        </div>
        {rotatedSecret !== null ? (
          <ProjectsOneTimeSecret secret={rotatedSecret} />
        ) : null}
      </ProjectsCard>
    </div>
  )
}
