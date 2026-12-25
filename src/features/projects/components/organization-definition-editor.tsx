'use client'

import { useRouter } from 'next/navigation'
import { useId, useRef, useState, type FormEvent } from 'react'
import type { ClientAppError } from '@876/projects/shared/core/client/index'
import { Callout } from '@/design-system/data/callout'
import { ActionButton } from '@/design-system/primitives/action-button'
import { Button } from '@/design-system/primitives/button'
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
import { useUnsavedChanges } from '@/design-system/adaptive/form/use-unsaved-changes'

type Metadata = {
  name: string
  description: string | null
  position: number
  color?: string
  required?: boolean
}
type Result = { error: ClientAppError | null }

export function OrganizationDefinitionEditor({
  record,
  initial,
  maxName,
  archived = false,
  archiveDisabled = false,
  keepHistory = true,
  onSave,
  onArchive,
}: {
  record: string
  initial: Metadata
  maxName: number
  archived?: boolean
  archiveDisabled?: boolean
  keepHistory?: boolean
  onSave: (patch: Partial<Metadata>) => Promise<Result>
  onArchive: () => Promise<Result>
}) {
  const unsaved = useUnsavedChanges()
  const router = useRouter()
  const id = useId()
  const lock = useRef(false)
  const [editing, setEditing] = useState(false)
  const [confirm, setConfirm] = useState(false)
  const [busy, setBusy] = useState(false)
  const [initialValues, setInitialValues] = useState(initial)
  const [draft, setDraft] = useState(initial)
  const [position, setPosition] = useState(String(initial.position))
  const [error, setError] = useState<string | null>(null)
  const [feedback, setFeedback] = useState<string | null>(null)
  const action = archived ? 'Restore' : 'Archive'

  async function run(operation: () => Promise<Result>, message: string) {
    if (lock.current) return false
    lock.current = true
    setBusy(true)
    setFeedback(null)
    setError(null)
    try {
      const result = await operation()
      if (result.error) {
        setError(result.error.message)
        return false
      }
      setFeedback(message)
      unsaved.markClean()
      router.refresh()
      return true
    } catch {
      setError('The update could not be saved. Try again.')
      return false
    } finally {
      lock.current = false
      setBusy(false)
    }
  }

  const nextPosition = Number(position)
  const positionValid =
    position.length > 0 &&
    Number.isInteger(nextPosition) &&
    nextPosition >= 0 &&
    nextPosition <= 99999
  const next = {
    ...draft,
    name: draft.name.trim(),
    description: draft.description?.trim() || null,
    position: nextPosition,
  }
  const patch: Partial<Metadata> = {
    ...(next.name !== initialValues.name ? { name: next.name } : {}),
    ...(next.description !== (initialValues.description?.trim() || null)
      ? { description: next.description }
      : {}),
    ...(next.position !== initialValues.position
      ? { position: next.position }
      : {}),
    ...(next.color !== initialValues.color ? { color: next.color } : {}),
    ...(next.required !== initialValues.required
      ? { required: next.required }
      : {}),
  }

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (!next.name || !positionValid || !Object.keys(patch).length) return
    if (await run(() => onSave(patch), 'Changes saved.')) {
      setInitialValues(next)
      setDraft(next)
      setEditing(false)
    }
  }

  return (
    <div className="flex min-w-0 flex-col items-start gap-2">
      <div className="flex flex-wrap gap-2">
        {!archived ? (
          <Button
            variant="secondary"
            size="sm"
            type="button"
            disabled={busy}
            onClick={() => {
              setDraft(initialValues)
              setPosition(String(initialValues.position))
              setError(null)
              setEditing(!editing)
            }}
            aria-expanded={editing}
          >
            {editing ? 'Cancel edit' : 'Edit ' + initial.name}
          </Button>
        ) : null}
        <AlertDialog
          open={confirm}
          onOpenChange={(open) => {
            if (!lock.current) {
              setError(null)
              setConfirm(open)
            }
          }}
        >
          <AlertDialogTrigger
            render={
              <Button
                variant="secondary"
                size="sm"
                disabled={busy || archiveDisabled}
              />
            }
          >
            {action} {record}
          </AlertDialogTrigger>
          <AlertDialogContent>
            <AlertDialogHeader>
              <AlertDialogTitle>
                {action} {initial.name}?
              </AlertDialogTitle>
              <AlertDialogDescription>
                {archived
                  ? 'This makes it available to select again.'
                  : keepHistory
                    ? 'It will no longer be available for new work. Existing records are not deleted.'
                    : 'It will no longer be available for new work.'}
              </AlertDialogDescription>
            </AlertDialogHeader>
            {error ? (
              <Callout tone="negative" role="alert" label="Update failed">
                {error}
              </Callout>
            ) : null}
            <AlertDialogFooter>
              <AlertDialogCancel disabled={busy}>Cancel</AlertDialogCancel>
              <AlertDialogAction
                variant={archived ? 'default' : 'destructive'}
                loading={busy}
                onClick={async () => {
                  if (
                    await run(onArchive, archived ? 'Restored.' : 'Archived.')
                  )
                    setConfirm(false)
                }}
              >
                {action}
              </AlertDialogAction>
            </AlertDialogFooter>
          </AlertDialogContent>
        </AlertDialog>
      </div>
      {error && !confirm ? (
        <Callout tone="negative" role="alert" label="Update failed">
          {error}
        </Callout>
      ) : null}
      {feedback ? (
        <p role="status" className="text-small text-good">
          {feedback}
        </p>
      ) : null}
      {editing ? (
        <form
          {...unsaved.formProps}
          onSubmit={save}
          aria-label={`Edit ${initial.name}`}
          className="flex min-w-0 flex-col gap-2"
        >
          {unsaved.prompt}
          <label htmlFor={id + '-name'}>Name</label>
          <Input
            id={id + '-name'}
            required
            maxLength={maxName}
            value={draft.name}
            disabled={busy}
            onChange={(event) =>
              setDraft({ ...draft, name: event.target.value })
            }
          />
          <label htmlFor={id + '-description'}>Description</label>
          <Textarea
            id={id + '-description'}
            maxLength={500}
            value={draft.description ?? ''}
            disabled={busy}
            onChange={(event) =>
              setDraft({ ...draft, description: event.target.value })
            }
          />
          <label htmlFor={id + '-position'}>Sort position</label>
          <Input
            id={id + '-position'}
            type="number"
            min={0}
            max={99999}
            required
            value={position}
            disabled={busy}
            onChange={(event) => setPosition(event.target.value)}
          />
          {draft.color !== undefined ? (
            <>
              <label htmlFor={id + '-color'}>Color</label>
              <Input
                id={id + '-color'}
                type="color"
                value={draft.color}
                disabled={busy}
                onChange={(event) =>
                  setDraft({ ...draft, color: event.target.value })
                }
              />
            </>
          ) : null}
          {draft.required !== undefined ? (
            <label htmlFor={id + '-required'} className="flex gap-2">
              <input
                id={id + '-required'}
                type="checkbox"
                checked={draft.required}
                disabled={busy}
                onChange={(event) =>
                  setDraft({ ...draft, required: event.target.checked })
                }
              />
              Required
            </label>
          ) : null}
          <ActionButton
            type="submit"
            size="sm"
            busy={busy}
            disabled={
              !next.name || !positionValid || !Object.keys(patch).length
            }
          >
            Save changes
          </ActionButton>
        </form>
      ) : null}
    </div>
  )
}
