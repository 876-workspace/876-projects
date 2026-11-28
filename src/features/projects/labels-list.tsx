'use client'

import type { Label } from '@876/projects/contracts'
import { Badge } from '@/components/ui/components/badge'
import { Empty, EmptyHeader, EmptyMedia, EmptyTitle } from '@/components/ui/components/empty'
import { TagIcon } from '@/components/ui/icons'
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/components/table'
import { MobileList, MobileListCell, MobileListEmpty } from './mobile-list.js'

export type LabelsTableProps = {
  labels: readonly Label[]
}

function LabelCell({ label }: { label: Label }) {
  return (
    <MobileListCell
      avatar={label.name.slice(0, 1).toUpperCase()}
      avatarStyle={{ backgroundColor: label.color }}
      title={label.name}
      subtitle={label.description || label.color}
    />
  )
}

export function LabelsTable({ labels }: LabelsTableProps) {
  return (
    <>
      <MobileList>
        {labels.length === 0 ? (
          <MobileListEmpty>No labels yet</MobileListEmpty>
        ) : (
          labels.map((label) => <LabelCell key={label.id} label={label} />)
        )}
      </MobileList>
      <div className="ds-card hidden w-full overflow-hidden sm:block">
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>Label</TableHead>
              <TableHead>Color</TableHead>
              <TableHead>Description</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {labels.length === 0 ? (
              <TableRow>
                <TableCell colSpan={3} className="p-0">
                  <Empty className="py-10">
                    <EmptyHeader>
                      <EmptyMedia variant="icon">
                        <TagIcon className="size-6" />
                      </EmptyMedia>
                      <EmptyTitle>No labels yet</EmptyTitle>
                    </EmptyHeader>
                  </Empty>
                </TableCell>
              </TableRow>
            ) : (
              labels.map((label) => (
                <TableRow key={label.id} className="transition-colors">
                  <TableCell>
                    <Badge
                      variant="outline"
                      className="gap-1.5 font-medium"
                      style={{ borderColor: label.color }}
                    >
                      <span
                        className="size-2 rounded-full"
                        style={{ backgroundColor: label.color }}
                        aria-hidden="true"
                      />
                      {label.name}
                    </Badge>
                  </TableCell>
                  <TableCell className="text-fg-muted font-mono text-xs">
                    {label.color}
                  </TableCell>
                  <TableCell className="text-fg-muted text-caption">
                    {label.description || '—'}
                  </TableCell>
                </TableRow>
              ))
            )}
          </TableBody>
        </Table>
      </div>
    </>
  )
}
