'use client'

import { useState } from 'react'
import Link from 'next/link'
import { useRouter } from 'next/navigation'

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
import { Badge } from '@/design-system/primitives/badge'
import { ActionButton } from '@/design-system/primitives/action-button'
import { Button } from '@/design-system/primitives/button'
import { reportRequest } from '@/features/reports/saved/request'
import type { Dashboard } from './model'
import { DashboardNameDialog } from './name-dialog'

const url = (id: string) => `/api/dashboards/${encodeURIComponent(id)}`

export function DashboardsList({ dashboards }: { dashboards: Dashboard[] }) {
  const router = useRouter()
  const [dialog, setDialog] = useState<
    { kind: 'new' } | { kind: 'rename' | 'delete'; dashboard: Dashboard } | null
  >(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const close = () => setDialog(null)

  async function run(
    path: string,
    method: 'POST' | 'PATCH' | 'DELETE',
    body?: unknown
  ) {
    setBusy(true)
    setError(null)
    const result = await reportRequest(path, method, body)
    setBusy(false)
    if (result.error !== null) setError(result.error)
    else router.refresh()
  }

  async function create(name: string) {
    const result = await reportRequest('/api/dashboards', 'POST', { name })
    if (result.error !== null) return result.error
    if (result.data?.id) router.push(`/dashboards/${result.data.id}`)
    router.refresh()
    return null
  }

  async function rename(id: string, name: string) {
    const result = await reportRequest(url(id), 'PATCH', { name })
    if (result.error !== null) return result.error
    router.refresh()
    return null
  }

  return (
    <div className="flex min-w-0 flex-col gap-4">
      <div className="flex justify-end">
        <Button onClick={() => setDialog({ kind: 'new' })}>
          New dashboard
        </Button>
      </div>
      {error ? (
        <Callout tone="negative" role="alert" label="That did not work">
          {error}
        </Callout>
      ) : null}
      {dashboards.length === 0 ? (
        <p className="text-small text-fg-muted">
          You have no dashboards yet. Home shows its usual view.
        </p>
      ) : (
        <ul className="divide-line divide-y">
          {dashboards.map((dashboard) => (
            <li
              key={dashboard.id}
              className="flex min-w-0 flex-wrap items-center gap-2 py-2"
            >
              <Link
                href={`/dashboards/${encodeURIComponent(dashboard.id)}`}
                className="text-small text-fg inline-flex min-h-11 min-w-0 flex-1 items-center gap-2 font-medium hover:underline"
              >
                <span className="truncate">{dashboard.name}</span>
                {dashboard.home ? <Badge tone="info">Home</Badge> : null}
              </Link>
              <ActionButton
                size="sm"
                variant="ghost"
                busy={busy}
                aria-label={
                  dashboard.home
                    ? `Stop using ${dashboard.name} as Home`
                    : `Use ${dashboard.name} as Home`
                }
                onClick={() =>
                  run(url(dashboard.id), 'PATCH', { home: !dashboard.home })
                }
              >
                {dashboard.home ? 'Stop using as Home' : 'Use as Home'}
              </ActionButton>
              <ActionButton
                size="sm"
                variant="ghost"
                busy={busy}
                aria-label={`Duplicate ${dashboard.name}`}
                onClick={() =>
                  run('/api/dashboards', 'POST', { copyOf: dashboard.id })
                }
              >
                Duplicate
              </ActionButton>
              <Button
                size="sm"
                variant="ghost"
                aria-label={`Rename ${dashboard.name}`}
                onClick={() => setDialog({ kind: 'rename', dashboard })}
              >
                Rename
              </Button>
              <Button
                size="sm"
                variant="ghost"
                aria-label={`Delete ${dashboard.name}`}
                onClick={() => setDialog({ kind: 'delete', dashboard })}
              >
                Delete
              </Button>
            </li>
          ))}
        </ul>
      )}

      {dialog?.kind === 'new' ? (
        <DashboardNameDialog
          title="New dashboard"
          submitLabel="Create dashboard"
          onClose={close}
          onSubmit={create}
        />
      ) : null}
      {dialog?.kind === 'rename' ? (
        <DashboardNameDialog
          title="Rename dashboard"
          submitLabel="Rename"
          initial={dialog.dashboard.name}
          onClose={close}
          onSubmit={(name) => rename(dialog.dashboard.id, name)}
        />
      ) : null}
      {dialog?.kind === 'delete' ? (
        <AlertDialog open onOpenChange={(open) => (open ? undefined : close())}>
          <AlertDialogContent size="sm">
            <AlertDialogHeader>
              <AlertDialogTitle>
                Delete “{dialog.dashboard.name}”?
              </AlertDialogTitle>
              <AlertDialogDescription>
                The records its insights count stay. Only this dashboard is
                removed.
              </AlertDialogDescription>
            </AlertDialogHeader>
            <AlertDialogFooter>
              <AlertDialogCancel>Cancel</AlertDialogCancel>
              <AlertDialogAction
                variant="destructive"
                loading={busy}
                onClick={async () => {
                  const id = dialog.dashboard.id
                  close()
                  await run(url(id), 'DELETE')
                }}
              >
                Delete dashboard
              </AlertDialogAction>
            </AlertDialogFooter>
          </AlertDialogContent>
        </AlertDialog>
      ) : null}
    </div>
  )
}
