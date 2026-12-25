import 'server-only'

import Link from 'next/link'
import { notFound } from 'next/navigation'

import { Callout } from '@/design-system/data/callout'
import { Card, CardContent } from '@/design-system/data/card'
import { createElement } from 'react'

import { Pencil } from '@/components/ui/icons'
import type { PageAction } from '@/design-system/adaptive/actions/types'
import { RecordDetail } from '@/design-system/adaptive/record-detail/record-detail'
import type { FilterQueryInput } from '@/components/patterns/filter-href'
import { loadRecordIssues } from '@/features/projects/issues/issue-list-data'
import { RecordIssuesSection } from '@/features/projects/issues/record-issues'
import { projects } from '@/lib/clients/projects'
import { DeleteLabel, LabelEditor } from './label-record-actions.js'

type Mode =
  | { kind: 'edit' }
  | {
      kind: 'detail'
      canEdit: boolean
      canDelete: boolean
      searchParams: FilterQueryInput
    }

export async function LabelRecordData({
  orgId,
  labelId,
  mode,
}: {
  orgId: string
  labelId: string
  mode: Mode
}) {
  const result = await projects.labels.retrieve(orgId, labelId)
  if (result.error?.code === 'projects/label-not-found') notFound()
  if (result.error || !result.data)
    return (
      <Callout tone="negative" role="alert" label="Label could not be loaded">
        {result.error?.message ?? 'Try opening the label again.'}
      </Callout>
    )

  const label = result.data
  const list = await projects.labels.list(orgId)
  const records = list.data?.data ?? []
  const parent = records.find((record) => record.id === label.parentId)
  const children = label.isGroup
    ? records.filter((record) => record.parentId === label.id)
    : []

  if (mode.kind === 'edit')
    return (
      <LabelEditor
        label={label}
        groups={
          list.error
            ? null
            : records.filter(
                (record) => record.isGroup && record.id !== label.id
              )
        }
      />
    )

  // A group only holds labels; Issues carry the labels in it.
  const issues = label.isGroup
    ? null
    : await loadRecordIssues({ label: label.id }, mode.searchParams)

  return (
    <RecordDetail.Root className="flex min-w-0 flex-col gap-4">
      <RecordDetail.Header
        title={label.name}
        back={{ href: '/labels', label: 'Labels' }}
        meta={[label.isGroup ? 'Label group' : (parent?.name ?? null)]}
        actions={labelRecordActions({ id: label.id, canEdit: mode.canEdit })}
      />
      <Card>
        <CardContent className="space-y-5">
          <dl className="space-y-3">
            <div>
              <dt className="font-medium">Color</dt>
              <dd className="flex items-center gap-2">
                <span
                  aria-hidden="true"
                  className="size-3 rounded-full"
                  style={{ backgroundColor: label.color }}
                />
                {label.color}
              </dd>
            </div>
            <div>
              <dt className="font-medium">Description</dt>
              <dd className="whitespace-pre-wrap">
                {label.description || 'No description'}
              </dd>
            </div>
            <div>
              <dt className="font-medium">
                {label.isGroup ? 'Labels in this group' : 'Group'}
              </dt>
              <dd>
                {list.error ? (
                  'Group information could not be loaded.'
                ) : label.isGroup ? (
                  children.length ? (
                    <ul>
                      {children.map((child) => (
                        <li key={child.id}>
                          <Link
                            className="text-accent-fg hover:underline"
                            href={`/labels/${encodeURIComponent(child.id)}`}
                          >
                            {child.name}
                          </Link>
                        </li>
                      ))}
                    </ul>
                  ) : (
                    'No labels in this group'
                  )
                ) : parent ? (
                  <Link
                    className="text-accent-fg hover:underline"
                    href={`/labels/${encodeURIComponent(parent.id)}`}
                  >
                    {parent.name}
                  </Link>
                ) : (
                  'No group'
                )}
              </dd>
            </div>
          </dl>
          {mode.canDelete ? (
            <div className="flex flex-wrap gap-2">
              <DeleteLabel label={label} />
            </div>
          ) : null}
        </CardContent>
      </Card>
      {issues ? (
        <RecordIssuesSection
          issues={issues}
          title="Issues"
          empty="No issues have this label"
        />
      ) : null}
    </RecordDetail.Root>
  )
}

/** Built once at module scope: action icons travel through the phone registry. */
const EDIT_ICON = createElement(Pencil, { 'aria-hidden': true })

/** The label record's header actions (D05): Edit, for viewers who may edit. */
export function labelRecordActions(label: {
  id: string
  canEdit: boolean
}): PageAction[] {
  if (!label.canEdit) return []
  return [
    {
      id: 'label.edit',
      kind: 'link',
      href: `/labels/${encodeURIComponent(label.id)}/edit`,
      label: 'Edit',
      icon: EDIT_ICON,
      placement: 'primary',
    },
  ]
}
