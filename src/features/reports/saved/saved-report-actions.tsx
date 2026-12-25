'use client'

import { useState } from 'react'
import { useRouter } from 'next/navigation'
import type { ReportDefinition } from '@876/projects/reports'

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
import { ActionButton } from '@/design-system/primitives/action-button'
import { Button } from '@/design-system/primitives/button'
import { viewerHref, type ViewerState } from '../viewer/url-state'
import type { SavedReportEntry } from './model'
import { PinToggle } from './pin-toggle'
import { reportRequest } from './request'
import { SaveReportDialog, type SaveReportValues } from './save-report-dialog'

/** What the viewer knows about saving and pinning the report on screen. */
export type ViewerSaved = {
  /** The saved report the URL names, when the viewer can open it. */
  report: SavedReportEntry | null
  pinned: boolean
  canShare: boolean
  /** Why the saved report, or the saved state, could not be shown. */
  problem: string | null
}

export function SavedReportActions({
  definition,
  state,
  saved,
}: {
  definition: ReportDefinition
  /** `null` until the report has a query worth saving. */
  state: ViewerState | null
  saved: ViewerSaved
}) {
  const router = useRouter()
  const [dialog, setDialog] = useState<'save' | 'rename' | 'delete' | null>(
    null
  )
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const { report } = saved
  const owned = report?.owned ? report : null
  const view =
    definition.capabilities.chart && !state?.hideChart ? 'chart' : 'table'
  const close = () => setDialog(null)

  async function save(values: SaveReportValues) {
    if (!state) return null
    const result = await reportRequest('/api/reports/saved', 'POST', {
      ...values,
      view,
      spec: state.query,
    })
    if (result.error !== null) return result.error
    router.push(
      viewerHref(definition.key, { ...state, saved: result.data?.id }),
      { scroll: false }
    )
    router.refresh()
    return null
  }

  async function rename(id: string, values: SaveReportValues) {
    const result = await reportRequest(
      `/api/reports/saved/${encodeURIComponent(id)}`,
      'PATCH',
      values
    )
    if (result.error !== null) return result.error
    router.refresh()
    return null
  }

  async function change(method: 'PATCH' | 'DELETE', id: string) {
    setBusy(true)
    setError(null)
    const result = await reportRequest(
      `/api/reports/saved/${encodeURIComponent(id)}`,
      method,
      method === 'PATCH' && state ? { view, spec: state.query } : undefined
    )
    setBusy(false)
    close()
    if (result.error !== null) return setError(result.error)
    if (method === 'DELETE') router.push('/reports')
    router.refresh()
  }

  return (
    <div className="flex flex-wrap items-center gap-2">
      {error ? (
        <span role="alert" className="text-bad text-small">
          {error}
        </span>
      ) : null}
      <PinToggle
        target={
          report
            ? { type: 'saved', id: report.id }
            : { type: 'report', key: definition.key }
        }
        pinned={saved.pinned}
        name={report?.name ?? definition.name}
      />
      {owned ? (
        <>
          <Button size="sm" variant="ghost" onClick={() => setDialog('rename')}>
            Rename
          </Button>
          <Button size="sm" variant="ghost" onClick={() => setDialog('delete')}>
            Delete
          </Button>
        </>
      ) : null}
      {state && definition.capabilities.save ? (
        <>
          {owned ? (
            <ActionButton
              size="sm"
              busy={busy}
              onClick={() => change('PATCH', owned.id)}
            >
              Update
            </ActionButton>
          ) : null}
          <Button size="sm" variant="outline" onClick={() => setDialog('save')}>
            {report ? 'Save as new' : 'Save'}
          </Button>
        </>
      ) : null}

      {dialog === 'save' ? (
        <SaveReportDialog
          title="Save report"
          canShare={saved.canShare}
          onClose={close}
          onSubmit={save}
        />
      ) : null}
      {dialog === 'rename' && owned ? (
        <SaveReportDialog
          title="Rename saved report"
          initial={{
            name: owned.name,
            description: owned.description,
            visibility: owned.visibility,
          }}
          canShare={saved.canShare}
          onClose={close}
          onSubmit={(values) => rename(owned.id, values)}
        />
      ) : null}
      {dialog === 'delete' && owned ? (
        <AlertDialog open onOpenChange={(open) => (open ? undefined : close())}>
          <AlertDialogContent size="sm">
            <AlertDialogHeader>
              <AlertDialogTitle>Delete “{owned.name}”?</AlertDialogTitle>
              <AlertDialogDescription>
                The report data stays. Only this saved report is removed.
              </AlertDialogDescription>
            </AlertDialogHeader>
            <AlertDialogFooter>
              <AlertDialogCancel>Cancel</AlertDialogCancel>
              <AlertDialogAction
                variant="destructive"
                loading={busy}
                onClick={() => change('DELETE', owned.id)}
              >
                Delete report
              </AlertDialogAction>
            </AlertDialogFooter>
          </AlertDialogContent>
        </AlertDialog>
      ) : null}
    </div>
  )
}
