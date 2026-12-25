'use client'

import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { useId, useState, type FormEvent } from 'react'
import type { Release, UpdateReleaseInput } from '@876/projects/contracts'

import { Callout } from '@/design-system/data/callout'
import {
  Card,
  CardContent,
  CardHeader,
  CardTitle,
} from '@/design-system/data/card'
import { Input } from '@/design-system/forms/input'
import { Label } from '@/design-system/forms/label'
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
import { Button } from '@/design-system/primitives/button'
import { formatDateInput, parseDateInput } from '@/lib/date-input'
import { readApiJson } from './release-helpers.js'
import { useUnsavedChanges } from '@/design-system/adaptive/form/use-unsaved-changes'

const TEXT_FIELDS = [
  { key: 'version', label: 'Version', maxLength: 64, required: true },
  { key: 'name', label: 'Name', maxLength: 200, required: true },
  { key: 'tag', label: 'Tag', maxLength: 120, required: false },
  { key: 'commitSha', label: 'Commit SHA', maxLength: 64, required: false },
] as const

const DATE_FIELDS = [
  { key: 'startDate', label: 'Start date' },
  { key: 'releaseDate', label: 'Planned release date' },
] as const

function editInput(form: FormData, release: Release): UpdateReleaseInput {
  const input: UpdateReleaseInput = { expectedRevision: release.revision }
  const text = (key: string) => String(form.get(key) ?? '').trim()

  for (const { key, label, maxLength, required } of TEXT_FIELDS) {
    const value = text(key)
    if ((required && !value) || value.length > maxLength)
      throw new Error(`Enter a valid ${label.toLowerCase()}.`)
    if (value === (release[key] ?? '')) continue
    if (key === 'name' || key === 'version') input[key] = value
    else input[key] = value || null
  }

  const description = String(form.get('description') ?? '')
  if (description !== (release.description ?? ''))
    input.description = description || null

  for (const { key, label } of DATE_FIELDS) {
    const value = text(key)
    if (value === formatDateInput(release[key])) continue
    const parsed = value ? parseDateInput(value) : null
    if (value && parsed === null)
      throw new Error(`Enter a valid ${label.toLowerCase()}.`)
    input[key] = parsed
  }

  const build = text('buildNumber')
  if (build !== String(release.buildNumber ?? '')) {
    const value = Number(build)
    if (
      build &&
      (!/^\d+$/.test(build) || !Number.isSafeInteger(value) || value < 1)
    )
      throw new Error('Build number must be a positive whole number.')
    input.buildNumber = build ? value : null
  }

  return input
}

type ApiFailure = { error?: { code?: string; message?: string } | null }
const CONFLICT = 'projects/release-revision-conflict'

export function ReleaseEditForm({
  projectId,
  release,
}: {
  projectId: string
  release: Release
}) {
  const unsaved = useUnsavedChanges()
  const router = useRouter()
  const id = useId()
  const listHref = `/projects/${encodeURIComponent(projectId)}/releases`
  const detailHref = `${listHref}/${encodeURIComponent(release.id)}`
  const [pending, setPending] = useState<'PATCH' | 'DELETE' | null>(null)
  const [deleteOpen, setDeleteOpen] = useState(false)
  const [message, setMessage] = useState<string | null>(null)
  const [deleteError, setDeleteError] = useState<string | null>(null)

  async function mutate(method: 'PATCH' | 'DELETE', input: UpdateReleaseInput) {
    if (pending) return
    const deleting = method === 'DELETE'
    const report = deleting ? setDeleteError : setMessage
    report(null)
    setPending(method)
    try {
      const response = await fetch(`/api${detailHref}`, {
        method,
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(input),
      })
      if (!response.ok) {
        const failure = await readApiJson<ApiFailure>(response)
        report(
          failure?.error?.code === CONFLICT
            ? 'This release changed after you opened it. Copy any unsaved edits, then reopen the editor before trying again.'
            : (failure?.error?.message ??
                (deleting
                  ? 'The release could not be deleted.'
                  : 'The release could not be saved.'))
        )
        return
      }
      if (deleting) setDeleteOpen(false)
      unsaved.markClean()
      router.replace(deleting ? listHref : detailHref)
      router.refresh()
    } catch {
      report('Could not reach 876 Projects. Try again.')
    } finally {
      setPending(null)
    }
  }

  function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    try {
      const input = editInput(new FormData(event.currentTarget), release)
      if (Object.keys(input).length === 1) {
        setMessage('Make a change before saving.')
        return
      }
      void mutate('PATCH', input)
    } catch (error) {
      setMessage(
        error instanceof Error ? error.message : 'Check the release fields.'
      )
    }
  }

  return (
    <Card>
      <CardHeader>
        <CardTitle>Release details</CardTitle>
      </CardHeader>
      <CardContent className="space-y-5">
        <form {...unsaved.formProps} onSubmit={save} className="space-y-5">
          {unsaved.prompt}
          <div className="grid gap-4 md:grid-cols-2">
            {TEXT_FIELDS.map(({ key, label, required, maxLength }) => (
              <div className="space-y-2" key={key}>
                <Label htmlFor={`${id}-${key}`}>{label}</Label>
                <Input
                  id={`${id}-${key}`}
                  name={key}
                  defaultValue={release[key] ?? ''}
                  required={required}
                  maxLength={maxLength}
                />
              </div>
            ))}
            {DATE_FIELDS.map(({ key, label }) => (
              <div className="space-y-2" key={key}>
                <Label htmlFor={`${id}-${key}`}>{label}</Label>
                <Input
                  id={`${id}-${key}`}
                  name={key}
                  type="date"
                  defaultValue={formatDateInput(release[key])}
                />
              </div>
            ))}
            <div className="space-y-2">
              <Label htmlFor={`${id}-build`}>Build number</Label>
              <Input
                id={`${id}-build`}
                name="buildNumber"
                type="number"
                min={1}
                step={1}
                defaultValue={release.buildNumber ?? ''}
              />
            </div>
          </div>
          <div className="space-y-2">
            <Label htmlFor={`${id}-description`}>Description</Label>
            <Textarea
              id={`${id}-description`}
              name="description"
              defaultValue={release.description ?? ''}
              maxLength={10000}
            />
          </div>
          {message ? (
            <Callout tone="negative" role="alert">
              {message}
            </Callout>
          ) : null}
          <div className="flex flex-wrap gap-2">
            <Button
              type="submit"
              loading={pending === 'PATCH'}
              disabled={pending !== null}
            >
              Save release
            </Button>
            <Button
              type="button"
              variant="secondary"
              nativeButton={false}
              render={<Link href={detailHref} />}
            >
              Cancel
            </Button>
          </div>
        </form>
        <AlertDialog
          open={deleteOpen}
          onOpenChange={(open) => {
            if (pending === 'DELETE') return
            setDeleteError(null)
            setDeleteOpen(open)
          }}
        >
          <AlertDialogTrigger
            render={
              <Button
                type="button"
                variant="destructive"
                disabled={pending !== null}
              />
            }
          >
            Delete release
          </AlertDialogTrigger>
          <AlertDialogContent size="sm">
            <AlertDialogHeader>
              <AlertDialogTitle>Delete {release.version}?</AlertDialogTitle>
              <AlertDialogDescription>
                This permanently removes the release record. This cannot be
                undone.
              </AlertDialogDescription>
            </AlertDialogHeader>
            {deleteError ? (
              <Callout tone="negative" role="alert">
                {deleteError}
              </Callout>
            ) : null}
            <AlertDialogFooter>
              <AlertDialogCancel disabled={pending === 'DELETE'}>
                Cancel
              </AlertDialogCancel>
              <AlertDialogAction
                type="button"
                variant="destructive"
                loading={pending === 'DELETE'}
                onClick={() =>
                  void mutate('DELETE', { expectedRevision: release.revision })
                }
              >
                Delete release
              </AlertDialogAction>
            </AlertDialogFooter>
          </AlertDialogContent>
        </AlertDialog>
      </CardContent>
    </Card>
  )
}
