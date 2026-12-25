'use client'

import { useRouter } from 'next/navigation'
import { useId, useRef, useState, type FormEvent } from 'react'

import { Callout } from '@/design-system/data/callout'
import {
  Card,
  CardContent,
  CardHeader,
  CardTitle,
} from '@/design-system/data/card'
import { Input } from '@/design-system/forms/input'
import { Textarea } from '@/design-system/forms/textarea'
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogTrigger,
} from '@/design-system/overlays/alert-dialog'
import { Badge } from '@/design-system/primitives/badge'
import { ActionButton } from '@/design-system/primitives/action-button'
import { Button } from '@/design-system/primitives/button'
import { request } from '@/lib/client/request'
import { useUnsavedChanges } from '@/design-system/adaptive/form/use-unsaved-changes'

type TeamSettings = {
  id: string
  name: string
  description: string | null
  key: string
  slug: string
  status: 'active' | 'retired'
}

export function TeamSettingsManager({ team }: { team: TeamSettings }) {
  const unsaved = useUnsavedChanges()
  const router = useRouter()
  const id = useId()
  const inFlight = useRef(false)
  const [saved, setSaved] = useState(team)
  const [name, setName] = useState(team.name)
  const [description, setDescription] = useState(team.description ?? '')
  const [confirm, setConfirm] = useState(false)
  const [busy, setBusy] = useState(false)
  const [feedback, setFeedback] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)
  const endpoint = `/api/teams/${encodeURIComponent(team.id)}`
  const retired = saved.status === 'retired'
  const nextStatus = retired ? 'active' : 'retired'
  const action = retired ? 'Restore Team' : 'Retire Team'
  const nextDescription = description.trim() || null
  const draft = {
    ...(name.trim() !== saved.name ? { name: name.trim() } : {}),
    ...(nextDescription !== (saved.description?.trim() || null)
      ? { description: nextDescription }
      : {}),
  }

  async function mutate(
    path: string,
    method: 'PATCH' | 'POST',
    body: object,
    success: string
  ) {
    if (inFlight.current) return
    inFlight.current = true
    setBusy(true)
    setError(null)
    setFeedback(null)
    try {
      const result = await request<TeamSettings>(path, {
        method,
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify(body),
      })
      if (result.error || !result.data) {
        setError(
          result.error?.message ?? 'No confirmation was received. Try again.'
        )
        return
      }
      setSaved(result.data)
      if (method === 'PATCH') {
        setName(result.data.name)
        setDescription(result.data.description ?? '')
      }
      setConfirm(false)
      setFeedback(success)
      unsaved.markClean()
      router.refresh()
    } catch {
      setError('The Team could not be updated. Try again.')
    } finally {
      inFlight.current = false
      setBusy(false)
    }
  }

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (retired || !name.trim() || !Object.keys(draft).length) return
    void mutate(endpoint, 'PATCH', draft, 'Team settings saved.')
  }

  return (
    <Card>
      <CardHeader>
        <CardTitle role="heading" aria-level={2}>
          Team settings
        </CardTitle>
      </CardHeader>
      <CardContent className="flex flex-col gap-4">
        <div className="flex flex-wrap items-center gap-2">
          <Badge tone={retired ? 'neutral' : 'positive'}>
            {retired ? 'Retired' : 'Active'}
          </Badge>
          <span className="text-fg-muted text-caption">
            Issue key: {saved.key}. URL slug: {saved.slug}. These do not change
            when you edit the name.
          </span>
        </div>
        {feedback ? (
          <p role="status" className="text-good text-caption">
            {feedback}
          </p>
        ) : null}
        {error && !confirm ? (
          <Callout tone="negative" role="alert" label="Team update failed">
            {error}
          </Callout>
        ) : null}
        {!retired ? (
          <form
            {...unsaved.formProps}
            className="flex flex-col gap-3"
            onSubmit={submit}
            aria-label="Edit Team settings"
          >
            {unsaved.prompt}
            <label htmlFor={`${id}-name`} className="text-small">
              Name
            </label>
            <Input
              id={`${id}-name`}
              value={name}
              maxLength={120}
              required
              disabled={busy}
              onChange={(event) => setName(event.currentTarget.value)}
            />
            <label htmlFor={`${id}-description`} className="text-small">
              Description
            </label>
            <Textarea
              id={`${id}-description`}
              value={description}
              maxLength={10000}
              disabled={busy}
              onChange={(event) => setDescription(event.currentTarget.value)}
            />
            <div>
              <ActionButton
                type="submit"
                busy={busy}
                disabled={!name.trim() || !Object.keys(draft).length}
              >
                Save Team settings
              </ActionButton>
            </div>
          </form>
        ) : null}
        <div>
          <AlertDialog
            open={confirm}
            onOpenChange={(open) => {
              if (!inFlight.current) {
                setError(null)
                setConfirm(open)
              }
            }}
          >
            <AlertDialogTrigger
              render={<Button variant="secondary" disabled={busy} />}
            >
              {action}
            </AlertDialogTrigger>
            <AlertDialogContent>
              <AlertDialogHeader>
                <AlertDialogTitle>{action}?</AlertDialogTitle>
                <AlertDialogDescription>
                  {retired
                    ? `${saved.name} will return to the Active teams view.`
                    : `${saved.name} will move to Retired teams. This keeps the Team and its existing work and can be reversed.`}
                </AlertDialogDescription>
              </AlertDialogHeader>
              {error ? (
                <Callout
                  tone="negative"
                  role="alert"
                  label="Team status unchanged"
                >
                  {error}
                </Callout>
              ) : null}
              <AlertDialogFooter>
                <AlertDialogCancel disabled={busy}>Cancel</AlertDialogCancel>
                <AlertDialogAction
                  variant={retired ? 'default' : 'destructive'}
                  loading={busy}
                  onClick={() =>
                    void mutate(
                      endpoint + '/lifecycle',
                      'POST',
                      { status: nextStatus },
                      retired ? 'Team restored.' : 'Team retired.'
                    )
                  }
                >
                  {action}
                </AlertDialogAction>
              </AlertDialogFooter>
            </AlertDialogContent>
          </AlertDialog>
        </div>
      </CardContent>
    </Card>
  )
}
