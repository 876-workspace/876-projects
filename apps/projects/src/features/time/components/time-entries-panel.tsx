'use client'

import type { TimeEntry } from '@876/time'
import { TimeEntryTable } from '@876/time-ui/time-entry-table'
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from '@876/ui/alert-dialog'
import { AppError, type AppErrorValue } from '@876/ui/app-error'
import { useRouter } from 'next/navigation'
import { useState } from 'react'

import { timeClient } from '@/lib/client/time'

import { TimeEntryForm } from './time-entry-form'
import type { ProjectsTimeRow } from './time-entry-rows'
import type { TimeEntryProjectOption } from '@/types/time'

type Props = {
  rows: readonly ProjectsTimeRow[]
  projects: readonly TimeEntryProjectOption[]
  baseHref: string
  defaultDate: string
  projectId?: string | null
  canEdit: boolean
  createOpen: boolean
  editingEntry: TimeEntry | null
  emptyTitle: string
}

function withEntryParam(baseHref: string, value: string): string {
  const separator = baseHref.includes('?') ? '&' : '?'
  return `${baseHref}${separator}entry=${encodeURIComponent(value)}`
}

export function TimeEntriesPanel({
  rows,
  projects,
  baseHref,
  defaultDate,
  projectId = null,
  canEdit,
  createOpen,
  editingEntry,
  emptyTitle,
}: Props) {
  const router = useRouter()
  const [deleting, setDeleting] = useState<ProjectsTimeRow | null>(null)
  const [pending, setPending] = useState(false)
  const [error, setError] = useState<AppErrorValue | null>(null)

  async function confirmDelete() {
    if (!deleting || pending) return
    setPending(true)
    setError(null)
    const result = await timeClient.deleteEntry(deleting.id)
    setPending(false)
    if (result.error || !result.data) {
      setError(
        result.error ?? {
          code: 'projects/time-entry-delete-failed',
          message: 'The entry could not be deleted.',
        }
      )
      return
    }
    setDeleting(null)
    router.refresh()
  }

  if (rows.length === 0 && !createOpen && !editingEntry)
    return (
      <div className="space-y-4">
        <p className="text-muted-foreground text-sm">{emptyTitle}</p>
      </div>
    )

  return (
    <div className="space-y-4">
      {canEdit && (createOpen || editingEntry) ? (
        <TimeEntryForm
          key={editingEntry?.id ?? 'new'}
          projects={projects}
          projectId={projectId}
          defaultDate={defaultDate}
          closeHref={baseHref}
          entry={editingEntry}
        />
      ) : null}
      <TimeEntryTable
        entries={rows}
        detailBaseHref={baseHref}
        actions={{ edit: canEdit, clone: canEdit, remove: canEdit }}
        onEdit={(id) => router.push(withEntryParam(baseHref, id))}
        onClone={(id) => router.push(withEntryParam(baseHref, id))}
        onDelete={(id) => {
          const row = rows.find((entry) => entry.id === id) ?? null
          setError(null)
          setDeleting(row)
        }}
      />
      <AlertDialog
        open={deleting !== null}
        onOpenChange={(open) => {
          if (open) return
          setDeleting(null)
          setError(null)
        }}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Delete entry</AlertDialogTitle>
            <AlertDialogDescription>
              The logged time will be removed. This cannot be undone.
            </AlertDialogDescription>
          </AlertDialogHeader>
          {error ? (
            <AppError title="The entry could not be deleted" error={error} variant="form" />
          ) : null}
          <AlertDialogFooter>
            <AlertDialogCancel disabled={pending}>Cancel</AlertDialogCancel>
            <AlertDialogAction variant="destructive" disabled={pending} onClick={confirmDelete}>
              {pending ? 'Deleting…' : 'Delete'}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  )
}
