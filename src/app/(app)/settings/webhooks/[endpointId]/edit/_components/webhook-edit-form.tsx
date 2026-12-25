'use client'

import type { ClientAppError } from '@876/projects/shared/core/client/index'
import { useRouter } from 'next/navigation'
import { useState, type FormEvent } from 'react'

import { webhookEndpointsClient } from '@/lib/client'
import { generateWebhookSecret } from '@/lib/integration-mappers'
import { ProjectsOneTimeSecret } from '../../../../_components/one-time-secret.js'
import { ProjectsWebhookEventPicker } from '../../../_components/webhook-event-picker.js'
import { Callout } from '@/design-system/data/callout'
import {
  Card,
  CardContent,
  CardHeader,
  CardTitle,
} from '@/design-system/data/card'
import { Label } from '@/design-system/forms/label'
import { Input } from '@/design-system/forms/input'
import { Button, buttonVariants } from '@/design-system/primitives/button'
import Link from 'next/link'
import { useUnsavedChanges } from '@/design-system/adaptive/form/use-unsaved-changes'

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
  const unsaved = useUnsavedChanges()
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
    unsaved.markClean()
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
      <form
        {...unsaved.formProps}
        onSubmit={onSubmit}
        className="flex flex-col gap-4"
      >
        {unsaved.prompt}
        {error ? (
          <Callout tone="negative" role="alert" label="Endpoint not updated">
            {error.message}
          </Callout>
        ) : null}
        {saved ? (
          <p role="status" className="text-good text-small font-medium">
            Endpoint saved.
          </p>
        ) : null}
        <Card>
          <CardHeader>
            <CardTitle role="heading" aria-level={2}>
              Endpoint
            </CardTitle>
          </CardHeader>
          <CardContent>
            <div>
              <Label htmlFor="webhook-edit-url">URL</Label>
              <Input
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
              <Button type="submit" loading={pending}>
                Save endpoint
              </Button>
              <Link
                href={`/settings/webhooks/${encodeURIComponent(endpointId)}`}
                className={buttonVariants({ variant: 'secondary' })}
              >
                Cancel
              </Link>
            </div>
          </CardContent>
        </Card>
      </form>
      <Card>
        <CardHeader>
          <CardTitle role="heading" aria-level={2}>
            Signing secret
          </CardTitle>
        </CardHeader>
        <CardContent className="flex flex-col gap-3">
          <p className="text-fg-muted text-small">
            Rotation replaces the signing secret immediately. The new value is
            shown once — update the receiver before rotating.
          </p>
          <div>
            <Button
              type="button"
              variant="secondary"
              loading={pending}
              onClick={() => void onRotate()}
            >
              Rotate secret
            </Button>
          </div>
          {rotatedSecret !== null ? (
            <ProjectsOneTimeSecret secret={rotatedSecret} />
          ) : null}
        </CardContent>
      </Card>
    </div>
  )
}
