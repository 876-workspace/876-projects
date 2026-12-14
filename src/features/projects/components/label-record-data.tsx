import 'server-only'

import Link from 'next/link'
import { notFound } from 'next/navigation'

import { Callout } from '@/design-system/data/callout'
import {
  Card,
  CardContent,
  CardHeader,
  CardTitle,
} from '@/design-system/data/card'
import { buttonVariants } from '@/design-system/primitives/button'
import { projects } from '@/lib/clients/projects'
import { DeleteLabel, LabelEditor } from './label-record-actions.js'

type Mode =
  { kind: 'edit' } | { kind: 'detail'; canEdit: boolean; canDelete: boolean }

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
  const href = `/labels/${encodeURIComponent(label.id)}`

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

  return (
    <Card>
      <CardHeader>
        <CardTitle>{label.name}</CardTitle>
      </CardHeader>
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
        <div className="flex flex-wrap gap-2">
          {mode.canEdit ? (
            <Link
              href={`${href}/edit`}
              className={buttonVariants({ variant: 'secondary' })}
            >
              Edit label
            </Link>
          ) : null}
          {mode.canDelete ? <DeleteLabel label={label} /> : null}
        </div>
      </CardContent>
    </Card>
  )
}
