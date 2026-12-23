'use client'

import { useState } from 'react'
import type { WorkHandoff } from '@876/projects/contracts'
import { MoreHorizontalIcon } from '@/components/ui/icons'
import { Callout } from '@/design-system/data/callout'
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
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from '@/design-system/overlays/dropdown-menu'
import { workHandoffsClient } from '@/lib/client'

type Action = 'stop-reporting' | 'close'

const COPY: Record<
  Action,
  { label: string; busy: string; description: (agent: string) => string }
> = {
  'stop-reporting': {
    label: 'Stop reporting',
    busy: 'Stopping…',
    description: (agent) =>
      `${agent} can no longer send updates. Its work is not stopped.`,
  },
  close: {
    label: 'Close handoff',
    busy: 'Closing…',
    description: (agent) =>
      `Unfinished phases can be given to someone else. This does not stop ${agent}.`,
  },
}

/** The menu of one handoff. The routes check the permission again. */
export function HandoffActions({
  handoff,
  onChanged,
}: {
  handoff: WorkHandoff
  onChanged: (handoff: WorkHandoff) => void
}) {
  const [action, setAction] = useState<Action | null>(null)
  // Keeps the words in place while the closed dialog fades out.
  const [shown, setShown] = useState<Action>('close')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  if (handoff.status === 'closed') return null

  const available: Action[] =
    handoff.key?.state === 'active' ? ['stop-reporting', 'close'] : ['close']
  const copy = COPY[shown]

  const ask = (next: Action) => {
    setError(null)
    setShown(next)
    setAction(next)
  }
  const confirm = async () => {
    if (busy) return
    setBusy(true)
    setError(null)
    try {
      const result =
        shown === 'close'
          ? await workHandoffsClient.close(handoff.id)
          : await workHandoffsClient.revokeKey(handoff.id)
      if (result.error) {
        setError(result.error.message)
        return
      }
      setAction(null)
      onChanged(result.data)
    } catch {
      setError('Could not reach 876 Projects. Try again.')
    } finally {
      setBusy(false)
    }
  }

  return (
    <>
      <DropdownMenu>
        <DropdownMenuTrigger
          aria-label={`Actions for ${handoff.title}`}
          className="focus-visible:outline-info text-fg-muted hover:text-fg hover:bg-filled rounded-control -my-2.5 -mr-2.5 flex size-11 shrink-0 items-center justify-center focus-visible:outline-2"
        >
          <MoreHorizontalIcon aria-hidden className="size-5" />
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end" className="w-44">
          {available.map((entry) => (
            <DropdownMenuItem key={entry} onClick={() => ask(entry)}>
              {COPY[entry].label}
            </DropdownMenuItem>
          ))}
        </DropdownMenuContent>
      </DropdownMenu>
      <AlertDialog
        open={action !== null}
        onOpenChange={(open) => {
          if (!open && !busy) setAction(null)
        }}
      >
        <AlertDialogContent size="sm">
          <AlertDialogHeader>
            <AlertDialogTitle>{copy.label}?</AlertDialogTitle>
            <AlertDialogDescription>
              {copy.description(handoff.harnessName)}
            </AlertDialogDescription>
          </AlertDialogHeader>
          {error ? (
            <Callout tone="negative" role="alert">
              {error}
            </Callout>
          ) : null}
          <AlertDialogFooter>
            <AlertDialogCancel disabled={busy}>Cancel</AlertDialogCancel>
            <AlertDialogAction
              type="button"
              disabled={busy}
              onClick={() => void confirm()}
            >
              {busy ? copy.busy : copy.label}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </>
  )
}
