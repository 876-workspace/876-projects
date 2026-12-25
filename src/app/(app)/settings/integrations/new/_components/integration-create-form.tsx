'use client'

import type { ClientAppError } from '@876/projects/shared/core/client/index'
import { useState, type FormEvent } from 'react'

import { integrationClientsClient } from '@/lib/client'
import { ProjectsOneTimeSecret } from '../../../_components/one-time-secret.js'

import { ProjectsIntegrationScopePicker } from './integration-scope-picker.js'
import { Button, buttonVariants } from '@/design-system/primitives/button'
import { Callout } from '@/design-system/data/callout'
import {
  Card,
  CardContent,
  CardHeader,
  CardTitle,
} from '@/design-system/data/card'
import { Label } from '@/design-system/forms/label'
import { Input } from '@/design-system/forms/input'
import Link from 'next/link'
import { useUnsavedChanges } from '@/design-system/adaptive/form/use-unsaved-changes'

export function IntegrationCreateForm() {
  const unsaved = useUnsavedChanges()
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
    unsaved.markClean()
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
          <Link
            href={'/settings/integrations'}
            className={buttonVariants({ variant: 'secondary' })}
          >
            Back to integrations
          </Link>
        </div>
      </div>
    )
  }

  return (
    <form
      {...unsaved.formProps}
      onSubmit={onSubmit}
      className="flex flex-col gap-4"
    >
      {unsaved.prompt}
      {error ? (
        <Callout tone="negative" role="alert" label="Client not created">
          {error.message}
        </Callout>
      ) : null}
      <Card>
        <CardHeader>
          <CardTitle role="heading" aria-level={2}>
            Client
          </CardTitle>
        </CardHeader>
        <CardContent className="flex flex-col gap-4">
          <div>
            <Label htmlFor="integration-client-name">Name</Label>
            <Input
              id="integration-client-name"
              name="name"
              maxLength={120}
              placeholder="CI sync"
              autoComplete="off"
            />
          </div>
          <ProjectsIntegrationScopePicker />
          <div className="flex items-center gap-2">
            <Button type="submit" loading={pending}>
              Create client
            </Button>
            <Link
              href={'/settings/integrations'}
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
