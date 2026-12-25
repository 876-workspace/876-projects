'use client'

import type { ClientAppError } from '@876/projects/shared/core/client/index'
import { useRouter } from 'next/navigation'
import { useState, type FormEvent } from 'react'
import { request } from '@/lib/client/request'
import { Card, CardContent } from '@/design-system/data/card'
import { Callout } from '@/design-system/data/callout'
import { Input } from '@/design-system/forms/input'
import { Button } from '@/design-system/primitives/button'
import { useUnsavedChanges } from '@/design-system/adaptive/form/use-unsaved-changes'

function slugFor(value: string) {
  return value
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '')
    .slice(0, 120)
}

function keyFor(value: string) {
  const letters = value.toUpperCase().replace(/[^A-Z0-9]/g, '')
  return letters.slice(0, 10)
}

export function TeamCreateForm() {
  const unsaved = useUnsavedChanges()
  const router = useRouter()
  const [name, setName] = useState('')
  const [key, setKey] = useState('')
  const [slug, setSlug] = useState('')
  const [pending, setPending] = useState(false)
  const [error, setError] = useState<ClientAppError | null>(null)
  const [created, setCreated] = useState(false)

  async function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (pending) return
    setPending(true)
    setError(null)
    setCreated(false)
    try {
      const result = await request<unknown>('/api/teams', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ name: name.trim(), key, slug }),
      })
      setPending(false)
      if (result.error) {
        setError(result.error)
        return
      }
      setName('')
      setKey('')
      setSlug('')
      setCreated(true)
      unsaved.markClean()
      router.refresh()
    } catch {
      setPending(false)
      setError({
        code: 'projects/team-create-failed',
        message: 'The Team could not be created. Try again.',
      })
    }
  }

  return (
    <Card>
      <CardContent>
        <form
          {...unsaved.formProps}
          onSubmit={onSubmit}
          className="flex flex-col gap-4"
        >
          {unsaved.prompt}
          <div>
            <h2 className="text-fg text-small font-semibold">
              Create an Open Team
            </h2>
            <p className="text-fg-muted text-caption mt-1">
              New Teams start Open. Closed and Private access will be available
              after organization-wide access checks are enabled.
            </p>
          </div>
          {error ? (
            <Callout tone="negative" role="alert" label="Team not created">
              {error.message}
            </Callout>
          ) : null}
          {created ? (
            <p role="status" className="text-good text-caption">
              Team created.
            </p>
          ) : null}
          <div className="grid gap-4 sm:grid-cols-3">
            <div className="flex min-w-0 flex-col gap-1.5">
              <label
                htmlFor="team-name"
                className="text-fg text-caption font-medium"
              >
                Name
              </label>
              <Input
                id="team-name"
                value={name}
                onChange={(event) => {
                  const next = event.target.value
                  setName(next)
                  setSlug(slugFor(next))
                  setKey(keyFor(next))
                }}
                maxLength={120}
                required
              />
            </div>
            <div className="flex min-w-0 flex-col gap-1.5">
              <label
                htmlFor="team-key"
                className="text-fg text-caption font-medium"
              >
                Issue key
              </label>
              <Input
                id="team-key"
                value={key}
                onChange={(event) => setKey(event.target.value.toUpperCase())}
                minLength={2}
                maxLength={10}
                pattern="[A-Z][A-Z0-9]{1,9}"
                required
              />
              <span className="text-fg-muted text-caption">
                2–10 uppercase letters or numbers
              </span>
            </div>
            <div className="flex min-w-0 flex-col gap-1.5">
              <label
                htmlFor="team-slug"
                className="text-fg text-caption font-medium"
              >
                URL slug
              </label>
              <Input
                id="team-slug"
                value={slug}
                onChange={(event) => setSlug(slugFor(event.target.value))}
                maxLength={120}
                pattern="[a-z0-9]+(-[a-z0-9]+)*"
                required
              />
            </div>
          </div>
          <div>
            <Button type="submit" loading={pending} disabled={!name.trim()}>
              Create Team
            </Button>
          </div>
        </form>
      </CardContent>
    </Card>
  )
}
