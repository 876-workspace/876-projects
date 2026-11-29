'use client'

import type { TimeEntry } from '@876/projects/shared/time/index'
import { useRouter } from 'next/navigation'
import { useState } from 'react'

import { timeClient } from '@/lib/client/time'
import { ProjectsButton } from '@/design-system/primitives/projects-button'
import {
  ProjectsDialog,
  ProjectsDialogClose,
  ProjectsDialogContent,
  ProjectsDialogDescription,
  ProjectsDialogFooter,
  ProjectsDialogHeader,
  ProjectsDialogTitle,
} from '@/design-system/overlays/projects-dialog'
import { ProjectsNotice } from '@/design-system/surfaces/projects-notice'

import { ProjectsTimeEntryTable } from './projects-time-entry-table.js'
import { TimeEntryForm } from './time-entry-form.js'
import type { ProjectsTimeRow } from './time-entry-rows.js'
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
  const [error, setError] = useState<{ code?: string; message: string } | null>(
    null
  )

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
      <div className="flex flex-col gap-4">
        <p className="text-fg-muted text-small">{emptyTitle}</p>
      </div>
    )

  return (
    <div className="flex flex-col gap-4">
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
      <ProjectsTimeEntryTable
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
      <ProjectsDialog
        open={deleting !== null}
        onOpenChange={(open) => {
          if (open) return
          setDeleting(null)
          setError(null)
        }}
      >
        <ProjectsDialogContent>
          <ProjectsDialogHeader>
            <ProjectsDialogTitle>Delete entry</ProjectsDialogTitle>
            <ProjectsDialogDescription>
              The logged time will be removed. This cannot be undone.
            </ProjectsDialogDescription>
          </ProjectsDialogHeader>
          {error ? (
            <ProjectsNotice
              title="The entry could not be deleted"
              description={error.message}
            />
          ) : null}
          <ProjectsDialogFooter>
            <ProjectsDialogClose
              render={
                <ProjectsButton type="button" variant="secondary">
                  Cancel
                </ProjectsButton>
              }
            />
            <ProjectsButton
              type="button"
              onClick={confirmDelete}
              disabled={pending}
              className="bg-bad hover:bg-bad/90"
            >
              {pending ? 'Deleting…' : 'Delete'}
            </ProjectsButton>
          </ProjectsDialogFooter>
        </ProjectsDialogContent>
      </ProjectsDialog>
    </div>
  )
}
