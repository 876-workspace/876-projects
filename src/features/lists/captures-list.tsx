'use client'

import { useMemo, useState } from 'react'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import type { CaptureListRow } from '@876/projects/contracts'

import { plansClient } from '@/lib/client/plans'
import { formatDate } from '@/features/projects/format-date'
import type { StatusTone } from '@/features/projects/status-tones'
import type { ServedRows } from '@/lib/views/view-list-request'

import { FormDialog, formResult, formText } from './form-dialog'
import { FormField } from './form-field'
import {
  choiceLabel,
  DateCell,
  NONE,
  PersonCell,
  ProjectCell,
  RecordName,
  StatusCell,
} from './list-cells'
import { ListSection } from './list-section'
import type { ListDefinition, ListPage } from './list-types'
import { RecordPicker } from './record-picker'

const RESOURCE = 'projects.captures'
const TONES: Readonly<Record<CaptureListRow['status'], StatusTone>> = {
  inbox: 'info',
  promoted: 'positive',
  discarded: 'neutral',
}
const statusLabel = (status: string) => choiceLabel(RESOURCE, 'status', status)

const definition: ListDefinition<CaptureListRow> = {
  copy: {
    section: 'Inbox',
    noun: 'ideas',
    empty: {
      title: 'No ideas yet',
      description: 'Ideas that people and agents capture wait here.',
    },
    noResults: { title: 'No ideas match' },
    error: { title: 'The inbox could not be loaded' },
  },
  searchPlaceholder: 'Search ideas…',
  columns: (context) => ({
    capture: {
      cell: ({ title, body, promotedIssue }) => (
        <RecordName
          name={title}
          detail={
            promotedIssue ? (
              <Link
                href={`/issues/${encodeURIComponent(promotedIssue.identifier)}`}
                className="hover:underline"
              >
                {`Became ${promotedIssue.identifier}`}
              </Link>
            ) : (
              body
            )
          }
        />
      ),
    },
    status: {
      cell: ({ status }) => (
        <StatusCell label={statusLabel(status)} tone={TONES[status]} />
      ),
    },
    project: {
      cell: ({ projectId, projectName }) => (
        <ProjectCell id={projectId} name={projectName} />
      ),
    },
    createdBy: {
      cell: ({ createdBy }) => <PersonCell id={createdBy} {...context} />,
    },
    created: {
      cell: ({ createdAt }) => <DateCell value={createdAt} />,
      cellClassName: 'text-fg-muted tabular-nums',
    },
    source: {
      cell: ({ source }) =>
        source ? choiceLabel(RESOURCE, 'source', source) : NONE,
      cellClassName: 'text-fg-muted',
    },
    updated: {
      cell: ({ updatedAt }) => <DateCell value={updatedAt} />,
      cellClassName: 'text-fg-muted tabular-nums',
    },
  }),
  phoneRow: () => ({
    label: ({ title }) => title,
    primary: ({ title }) => title,
    secondary: ({ status, projectName }) => [statusLabel(status), projectName],
    meta: ({ createdAt }) => formatDate(createdAt),
  }),
  groupValue: (capture, field) => {
    if (field === 'status') return capture.status
    if (field === 'project') return capture.projectId
    if (field === 'source') return capture.source
    return field === 'createdBy' ? capture.createdBy : null
  },
  groupLabel: ({ projectId, projectName }, field) =>
    field === 'project'
      ? projectId
        ? (projectName ?? 'Private project')
        : 'No project'
      : undefined,
}

/** The inbox: ideas that wait to become work. */
export function CapturesList({
  served,
  canEdit,
}: {
  served: ServedRows<ListPage<CaptureListRow>>
  canEdit: boolean
}) {
  const router = useRouter()
  const [developing, setDeveloping] = useState<CaptureListRow | null>(null)
  const withActions = useMemo<ListDefinition<CaptureListRow>>(
    () =>
      canEdit
        ? {
            ...definition,
            rowActions: (capture) =>
              capture.status === 'inbox'
                ? [
                    {
                      label: 'Develop into plan',
                      onSelect: () => setDeveloping(capture),
                    },
                  ]
                : [],
          }
        : definition,
    [canEdit]
  )
  return (
    <>
      <ListSection definition={withActions} served={served} />
      {developing ? (
        <FormDialog
          key={developing.id}
          title="Develop into plan"
          description={developing.title}
          submitLabel="Create plan"
          onClose={() => setDeveloping(null)}
          onSubmit={async (form) => {
            const project = formText(form, 'projectId')
            if (!project)
              return { ok: false, message: 'Choose a project for the plan.' }
            const result = await plansClient.developCapture(
              developing.id,
              project
            )
            if (result.data)
              router.push(
                `/projects/${encodeURIComponent(result.data.projectId)}/plans/${encodeURIComponent(result.data.id)}`
              )
            return formResult(result)
          }}
        >
          <FormField label="Project" htmlFor="capture-project" required>
            <RecordPicker
              id="capture-project"
              name="projectId"
              label="Project"
              record="project"
              defaultValue={
                developing.projectId && developing.projectName
                  ? {
                      value: developing.projectId,
                      label: developing.projectName,
                    }
                  : null
              }
            />
          </FormField>
        </FormDialog>
      ) : null}
    </>
  )
}
