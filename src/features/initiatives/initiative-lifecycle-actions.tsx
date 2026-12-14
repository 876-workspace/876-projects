'use client'

import { useRouter } from 'next/navigation'
import { useState } from 'react'
import type { Deleted, Initiative } from '@876/projects/contracts'

import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from '@/design-system/overlays/alert-dialog'
import { Button } from '@/design-system/primitives/button'
import { request } from '@/lib/client/request'

type Action = 'archive' | 'restore' | 'delete'
const NAMES: Record<Action, string> = {
  archive: 'Archive',
  restore: 'Restore',
  delete: 'Delete',
}
const EXPLANATION: Record<Action, string> = {
  archive:
    'The Initiative will be hidden from the active list. Its linked Projects and child Initiatives will remain. You can restore it from this page.',
  restore: 'The Initiative will return to the active list.',
  delete:
    'The server applies its deletion policy. This may permanently remove the Initiative rather than archive it. Linked Projects and child Initiatives themselves will not be deleted.',
}

export function InitiativeLifecycleActions({
  initiative,
}: {
  initiative: Pick<Initiative, 'id' | 'name' | 'archivedAt' | 'revision'>
}) {
  const router = useRouter()
  const [confirmedAction, setConfirmedAction] = useState<Action | null>(null)
  const [pending, setPending] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [saved, setSaved] = useState<{
    archive: boolean
    revision: number
  } | null>(null)
  const latest =
    saved && saved.revision >= initiative.revision
      ? saved
      : {
          archive: initiative.archivedAt !== null,
          revision: initiative.revision,
        }
  const archiveAction = latest.archive ? 'restore' : 'archive'

  function ask(action: Action) {
    setError(null)
    setConfirmedAction(action)
  }

  async function apply() {
    if (!confirmedAction || pending) return
    setError(null)
    setPending(true)
    const url = `/api/initiatives/${encodeURIComponent(initiative.id)}`
    try {
      if (confirmedAction === 'delete') {
        const result = await request<Deleted>(url, { method: 'DELETE' })
        if (!result.data || result.error) {
          setError(
            result.error?.message ?? 'The Initiative could not be deleted.'
          )
          return
        }
        setConfirmedAction(null)
        router.replace('/initiatives')
      } else {
        const result = await request<Initiative>(url, {
          method: 'PATCH',
          body: JSON.stringify({
            archived: confirmedAction === 'archive',
            expectedRevision: latest.revision,
          }),
        })
        if (!result.data || result.error) {
          if (result.error?.code === 'projects/initiative-revision-conflict') {
            setError(
              'This Initiative changed. Close the dialog, reopen the page, and try again.'
            )
          } else {
            setError(result.error?.message ?? 'The change could not be saved.')
          }
          return
        }
        setSaved({
          archive: result.data.archivedAt !== null,
          revision: result.data.revision,
        })
        setConfirmedAction(null)
      }
      router.refresh()
    } catch {
      setError('Could not reach 876 Projects. Try again.')
    } finally {
      setPending(false)
    }
  }

  return (
    <div className="flex flex-wrap gap-2" aria-label="Initiative lifecycle">
      <Button
        type="button"
        variant="secondary"
        onClick={() => ask(archiveAction)}
      >
        {NAMES[archiveAction]} Initiative
      </Button>
      <Button type="button" variant="destructive" onClick={() => ask('delete')}>
        Delete Initiative
      </Button>
      <AlertDialog
        open={confirmedAction !== null}
        onOpenChange={(open) => {
          if (!open && !pending) setConfirmedAction(null)
        }}
      >
        {confirmedAction ? (
          <AlertDialogContent size="sm">
            <AlertDialogHeader>
              <AlertDialogTitle>
                {NAMES[confirmedAction]} {initiative.name}?
              </AlertDialogTitle>
              <AlertDialogDescription>
                {EXPLANATION[confirmedAction]}
              </AlertDialogDescription>
            </AlertDialogHeader>
            {error ? (
              <p className="text-bad-fg" role="alert">
                {error}
              </p>
            ) : null}
            <AlertDialogFooter>
              <AlertDialogCancel disabled={pending}>Cancel</AlertDialogCancel>
              <AlertDialogAction
                type="button"
                variant={
                  confirmedAction === 'restore' ? 'default' : 'destructive'
                }
                disabled={pending}
                onClick={() => void apply()}
              >
                {pending ? 'Saving…' : `${NAMES[confirmedAction]} Initiative`}
              </AlertDialogAction>
            </AlertDialogFooter>
          </AlertDialogContent>
        ) : null}
      </AlertDialog>
    </div>
  )
}
