import { Fragment } from 'react'

import type { Label } from '@876/projects/contracts'

import {
  Card,
  CardContent,
  CardDescription,
  CardFooter,
  CardHeader,
} from '@/design-system/data/card'
import {
  Table,
  TableBody,
  TableCaption,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/design-system/data/table'
import { Empty, EmptyHeader, EmptyTitle } from '@/design-system/data/empty'

import { groupLabels } from '../label-groups.js'
import { LabelGroupSelect } from './label-group-select.js'

/** Projects-owned label list: groups with their child labels. */
export function ProjectsLabelsTable({
  labels,
  canEdit = false,
}: {
  labels: readonly Label[]
  canEdit?: boolean
}) {
  const { ungrouped, groups } = groupLabels(labels)
  const groupLabelRows = groups.map(({ group }) => group)
  const columns = [
    { key: 'label', header: 'Label' },
    { key: 'color', header: 'Color' },
    { key: 'description', header: 'Description' },
    ...(canEdit ? [{ key: 'group', header: 'Group' }] : []),
  ]
  const row = (label: Label, indent: boolean) => (
    <TableRow key={label.id}>
      <TableCell>
        <span
          className={`text-fg text-small inline-flex items-center gap-1.5 font-medium whitespace-nowrap ${
            indent ? 'pl-4' : ''
          }`}
        >
          <span
            className="size-2 shrink-0 rounded-full"
            style={{ backgroundColor: label.color }}
            aria-hidden="true"
          />
          {label.name}
          {label.isGroup ? (
            <span className="text-fg-muted text-caption font-normal">
              (group,{' '}
              {groups.find((g) => g.group.id === label.id)?.children.length ??
                0}{' '}
              labels)
            </span>
          ) : null}
        </span>
      </TableCell>
      <TableCell className="text-fg-muted text-caption font-mono">
        {label.color}
      </TableCell>
      <TableCell className="text-fg-muted text-caption">
        {label.description || '—'}
      </TableCell>
      {canEdit ? (
        <TableCell>
          {label.isGroup ? (
            '—'
          ) : (
            <LabelGroupSelect label={label} groups={groupLabelRows} />
          )}
        </TableCell>
      ) : null}
    </TableRow>
  )
  return (
    <Card aria-label="Labels">
      <CardHeader>
        <CardDescription>
          Labels available to organize work. A group holds labels; an item
          carries at most one label of a group.
        </CardDescription>
      </CardHeader>
      <CardContent className="px-0">
        <Table>
          <TableCaption className="sr-only">Labels</TableCaption>
          <TableHeader>
            <TableRow>
              {columns.map((column) => (
                <TableHead key={column.key}>{column.header}</TableHead>
              ))}
            </TableRow>
          </TableHeader>
          <TableBody>
            {labels.length === 0 ? (
              <TableRow>
                <TableCell colSpan={columns.length} className="py-8">
                  <Empty>
                    <EmptyHeader>
                      <EmptyTitle>No labels yet</EmptyTitle>
                    </EmptyHeader>
                  </Empty>
                </TableCell>
              </TableRow>
            ) : (
              <>
                {ungrouped.map((label) => row(label, false))}
                {groups.map(({ group, children }) => (
                  <Fragment key={group.id}>
                    {row(group, false)}
                    {children.map((child) => row(child, true))}
                  </Fragment>
                ))}
              </>
            )}
          </TableBody>
        </Table>
      </CardContent>
      <CardFooter className="text-fg-muted text-caption">
        {`${labels.length} labels`}
      </CardFooter>
    </Card>
  )
}
