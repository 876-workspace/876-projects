'use client'

import type { SavedPlanViewFilter, SavedView } from '@876/projects/contracts'
import { useRouter } from 'next/navigation'
import { useId, useRef, useState, type FormEvent } from 'react'

import { Button } from '@/design-system/primitives/button'
import { Input } from '@/design-system/forms/input'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/design-system/overlays/dialog'
import { request } from '@/lib/client/request'

type Action = 'create' | 'update' | 'delete'

export function PlanSavedViewActions({
  projectId,
  base,
  snapshot,
  view,
}: {
  projectId: string
  base: string
  snapshot: SavedPlanViewFilter
  view?: Pick<SavedView, 'id' | 'name'>
}) {
  const router = useRouter()
  const inputId = useId()
  const active = useRef(false)
  const [action, setAction] = useState<Action | null>(null)
  const [name, setName] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const title = action === 'delete' ? 'Delete Plans view' : action === 'update' ? 'Update Plans view' : 'Save Plans view'
  function open(next: Action) {
    setError('')
    setName(next === 'update' ? view?.name ?? '' : '')
    setAction(next)
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (!action || active.current || (action !== 'create' && !view) ||
        (action !== 'delete' && !name.trim())) return
    active.current = true
    setBusy(true)
    setError('')
    try {
      const result = await request<{ id: string }>(`/api/projects/${encodeURIComponent(projectId)}/plan-views`, {
        method: action === 'create' ? 'POST' : action === 'update' ? 'PATCH' : 'DELETE',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({
          ...(action === 'create' ? {} : { id: view!.id }),
          ...(action === 'delete' ? {} : { name: name.trim(), filters: snapshot }),
        }),
      })
      if (result.error || !result.data?.id) {
        setError(result.error?.message ?? 'The view could not be changed.')
        return
      }
      setAction(null)
      router.push(action === 'delete' ? base + '?status=active' : base + '?view=' + encodeURIComponent(result.data.id))
      router.refresh()
    } catch {
      setError('The view could not be changed. Try again.')
    } finally {
      active.current = false
      setBusy(false)
    }
  }

  return (
    <>
      <Button size="sm" variant="secondary" type="button" onClick={() => open('create')}>
        {view ? 'Save as new view' : 'Save view'}
      </Button>
      {view ? <>
        <Button size="sm" variant="secondary" type="button" onClick={() => open('update')}>Update view</Button>
        <Button size="sm" variant="secondary" type="button" onClick={() => open('delete')}>Delete view</Button>
      </> : null}
      <Dialog open={action !== null} onOpenChange={(value) => { if (!value && !active.current) setAction(null) }}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>{title}</DialogTitle>
            <DialogDescription>
              {action === 'delete' ? 'This only removes the saved view, not the plans.' : 'Save these filters for yourself in this project.'}
            </DialogDescription>
          </DialogHeader>
          <form onSubmit={submit} className="grid gap-3">
            {action !== 'delete' ? <>
              <label htmlFor={inputId}>View name</label>
              <Input id={inputId} value={name} required maxLength={120} disabled={busy}
                onChange={(event) => setName(event.currentTarget.value)} />
            </> : null}
            {error ? <p role="alert" className="text-bad">{error}</p> : null}
            <DialogFooter>
              <Button type="button" variant="secondary" disabled={busy} onClick={() => setAction(null)}>Cancel</Button>
              <Button type="submit" variant={action === 'delete' ? 'destructive' : 'default'} disabled={busy}>{title}</Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
    </>
  )
}
