'use client'

import { useState, type ComponentProps, type FormEvent } from 'react'
import { useRouter } from 'next/navigation'
import type { SavedView } from '@876/projects/contracts'
import {
  ViewHeading,
  type ViewHeadingProps,
} from '@/design-system/data/view-heading'
import { DropdownMenuItem } from '@/design-system/overlays/dropdown-menu'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/design-system/overlays/dialog'
import { Input } from '@/design-system/forms/input'
import { Button } from '@/design-system/primitives/button'
import { IssueFilterBar } from '../components/issue-filter-bar.js'
import type { workspaceIssueViewSnapshot } from './workspace-saved-view.js'

type Panel = 'create' | 'rename' | 'delete' | 'update' | 'visibility'

export function WorkspaceIssueFilterBar({
  heading,
  toolbar,
  snapshot,
  view,
  userId,
  canEdit,
}: {
  heading: ViewHeadingProps
  toolbar: ComponentProps<typeof IssueFilterBar>
  snapshot: ReturnType<typeof workspaceIssueViewSnapshot>
  view?: Pick<SavedView, 'id' | 'name' | 'visibility' | 'ownerUserId'>
  userId: string
  canEdit: boolean
}) {
  const router = useRouter()
  const [panel, setPanel] = useState<Panel | null>(null)
  const [name, setName] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const personal = view?.visibility === 'personal'
  const canChangeView =
    canEdit && view && (!personal || view.ownerUserId === userId)
  const labels: Record<Panel, string> = {
    create: view ? 'Save as new view' : 'Save view',
    update: 'Save changes to view',
    rename: 'Rename view',
    visibility: personal ? 'Share with workspace' : 'Make personal',
    delete: 'Delete view',
  }
  const actions: Panel[] = !canEdit
    ? []
    : [
        ...(canChangeView ? ['update' as const] : []),
        'create',
        ...(canChangeView
          ? [
              'rename' as const,
              ...(personal || view.ownerUserId === userId
                ? ['visibility' as const]
                : []),
              'delete' as const,
            ]
          : []),
      ]

  function show(next: Panel) {
    setError('')
    setName(next === 'rename' ? (view?.name ?? '') : '')
    setPanel(next)
  }

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (!panel || busy) return
    if ((panel === 'create' || panel === 'update') && !snapshot) return
    if (panel !== 'create' && !canChangeView) return
    setBusy(true)
    setError('')
    try {
      const data =
        panel === 'create'
          ? {
              ...snapshot,
              name: name.trim(),
              subjectType: 'issue',
              scopeType: 'tenant',
              visibility: 'personal',
            }
          : panel === 'update'
            ? snapshot
            : panel === 'rename'
              ? { name: name.trim() }
              : panel === 'visibility'
                ? { visibility: personal ? 'shared' : 'personal' }
                : null
      const result = await fetch(
        panel === 'create'
          ? '/api/saved-views'
          : `/api/saved-views/${encodeURIComponent(view!.id)}`,
        {
          method:
            panel === 'create'
              ? 'POST'
              : panel === 'delete'
                ? 'DELETE'
                : 'PATCH',
          ...(data
            ? {
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify(data),
              }
            : {}),
        }
      )
      const response = await result.json().catch(() => null)
      if (!result.ok) {
        setError(response?.error ?? 'The view could not be changed.')
        return
      }
      if (panel === 'create' || panel === 'update') {
        const id = panel === 'create' ? response?.data?.id : view?.id
        if (typeof id !== 'string') {
          setError('The new view could not be opened.')
          return
        }
        // The effective overlay was persisted; clear the URL filters so it
        // is not applied a second time.
        router.push(`/issues?view=${encodeURIComponent(id)}`)
      } else if (panel === 'delete') {
        router.push('/issues')
      }
      setPanel(null)
      router.refresh()
    } catch {
      setError('The view could not be changed. Try again.')
    } finally {
      setBusy(false)
    }
  }

  return (
    <>
      <IssueFilterBar
        {...toolbar}
        titleView={
          <ViewHeading
            {...heading}
            menuActions={
              actions.length
                ? actions.map((action) => (
                    <DropdownMenuItem key={action} onClick={() => show(action)}>
                      {labels[action]}
                    </DropdownMenuItem>
                  ))
                : undefined
            }
          />
        }
        filterFooter={
          actions.length ? (
            <div
              className="border-line flex flex-wrap gap-1 border-t pt-2"
              aria-label="Saved view actions"
            >
              {actions.map((action) => (
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  key={action}
                  onClick={() => show(action)}
                >
                  {labels[action]}
                </Button>
              ))}
            </div>
          ) : undefined
        }
      />
      <Dialog
        open={panel !== null}
        onOpenChange={(open) => {
          if (!open && !busy) setPanel(null)
        }}
      >
        {panel ? (
          <DialogContent>
            <form onSubmit={save} className="space-y-4">
              <DialogHeader>
                <DialogTitle>{labels[panel]}</DialogTitle>
                <DialogDescription>
                  {panel === 'delete'
                    ? 'This removes the saved view, not its Issues.'
                    : panel === 'visibility'
                      ? personal
                        ? 'Everyone who can view workspace Issues can find this view.'
                        : 'Only you will see this view.'
                      : panel === 'rename'
                        ? 'Only the name changes.'
                        : 'Save the current Issue filters and display for later.'}
                </DialogDescription>
              </DialogHeader>
              {panel === 'create' || panel === 'rename' ? (
                <label className="block">
                  Name
                  <Input
                    value={name}
                    onChange={(event) => setName(event.target.value)}
                    required
                    maxLength={120}
                  />
                </label>
              ) : null}
              {(panel === 'create' || panel === 'update') && !snapshot ? (
                <p role="alert">
                  Remove search, archived or unsupported filters before saving
                  this view.
                </p>
              ) : null}
              {error ? <p role="alert">{error}</p> : null}
              <DialogFooter>
                <Button
                  type="button"
                  variant="outline"
                  onClick={() => setPanel(null)}
                  disabled={busy}
                >
                  Cancel
                </Button>
                <Button
                  type="submit"
                  variant={panel === 'delete' ? 'destructive' : 'default'}
                  disabled={
                    busy ||
                    ((panel === 'create' || panel === 'update') && !snapshot) ||
                    ((panel === 'create' || panel === 'rename') && !name.trim())
                  }
                >
                  {panel === 'delete'
                    ? 'Delete'
                    : panel === 'visibility'
                      ? personal
                        ? 'Share'
                        : 'Make personal'
                      : 'Save'}
                </Button>
              </DialogFooter>
            </form>
          </DialogContent>
        ) : null}
      </Dialog>
    </>
  )
}
