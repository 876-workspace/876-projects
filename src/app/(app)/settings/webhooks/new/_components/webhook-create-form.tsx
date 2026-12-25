'use client'

import type { ClientAppError } from '@876/projects/shared/core/client/index'
import { useRouter } from 'next/navigation'
import { useState, type FormEvent } from 'react'

import { webhookEndpointsClient } from '@/lib/client'
import { ProjectsWebhookEventPicker } from '../../_components/webhook-event-picker.js'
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
  eventOptions: readonly string[]
}

export function WebhookCreateForm({ eventOptions }: Props) {
  const unsaved = useUnsavedChanges()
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
    unsaved.markClean()
    router.push('/settings/webhooks')
    router.refresh()
  }

  return (
    <form
      {...unsaved.formProps}
      onSubmit={onSubmit}
      className="flex flex-col gap-4"
    >
      {unsaved.prompt}
      {error ? (
        <Callout tone="negative" role="alert" label="Endpoint not created">
          {error.message}
        </Callout>
      ) : null}
      <Card>
        <CardHeader>
          <CardTitle role="heading" aria-level={2}>
            Endpoint
          </CardTitle>
        </CardHeader>
        <CardContent>
          <div>
            <Label htmlFor="webhook-endpoint-url">URL</Label>
            <Input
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
            <Button type="submit" loading={pending}>
              Create endpoint
            </Button>
            <Link
              href={'/settings/webhooks'}
              className={buttonVariants({ variant: 'secondary' })}
            >
              Cancel
            </Link>
          </div>
        </CardContent>
      </Card>
    </form>
  )
}
