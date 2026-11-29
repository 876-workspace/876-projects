import { Alert, AlertDescription, AlertTitle } from '@/components/ui/components/alert'
import { ExclamationTriangleIcon } from '@/components/ui/icons'
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/components/table'

import { formatDay } from '../finance/format-money.js'
import type { TemplatePreview } from './types.js'

export type TemplatePreviewTableProps = {
  preview: TemplatePreview
}

type MissingGroup = { label: string; keys: string[] }

function missingGroups(missing: TemplatePreview['missing']): MissingGroup[] {
  return [
    { label: 'Work item types', keys: missing.workItemTypes },
    { label: 'Workflow states', keys: missing.workflowStates },
    { label: 'Labels', keys: missing.labels },
  ].filter((group) => group.keys.length > 0)
}

function DateCell({ value }: { value: number | null }) {
  return (
    <TableCell className="text-fg-muted whitespace-nowrap tabular-nums">
      {value === null ? <span>—</span> : formatDay(value)}
    </TableCell>
  )
}

export function TemplatePreviewTable({ preview }: TemplatePreviewTableProps) {
  const missing = missingGroups(preview.missing)

  return (
    <div className="space-y-5">
      {missing.length > 0 ? (
        <Alert variant="destructive">
          <ExclamationTriangleIcon />
          <AlertTitle>Some references are missing here</AlertTitle>
          <AlertDescription>
            <ul className="ml-4 flex list-disc flex-col gap-1">
              {missing.map((group) => (
                <li key={group.label}>
                  {`${group.label}: ${group.keys.join(', ')}`}
                </li>
              ))}
            </ul>
          </AlertDescription>
        </Alert>
      ) : null}

      <p className="text-fg-muted text-small">
        {`Starts ${formatDay(preview.startDate)}`}
      </p>

      <section className="space-y-2">
        <h3 className="text-small font-semibold">Goals</h3>
        <div className="ds-card w-full overflow-hidden">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Goal</TableHead>
                <TableHead>Start</TableHead>
                <TableHead>End</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {preview.goals.length === 0 ? (
                <TableRow>
                  <TableCell
                    colSpan={3}
                    className="text-fg-muted py-8 text-center"
                  >
                    No goals
                  </TableCell>
                </TableRow>
              ) : (
                preview.goals.map((goal) => (
                  <TableRow key={goal.ref} className="transition-colors">
                    <TableCell className="font-medium">{goal.name}</TableCell>
                    <DateCell value={goal.start} />
                    <DateCell value={goal.end} />
                  </TableRow>
                ))
              )}
            </TableBody>
          </Table>
        </div>
      </section>

      <section className="space-y-2">
        <h3 className="text-small font-semibold">Work items</h3>
        <div className="ds-card w-full overflow-hidden">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Work item</TableHead>
                <TableHead>Start</TableHead>
                <TableHead>Due</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {preview.workItems.length === 0 ? (
                <TableRow>
                  <TableCell
                    colSpan={3}
                    className="text-fg-muted py-8 text-center"
                  >
                    No work items
                  </TableCell>
                </TableRow>
              ) : (
                preview.workItems.map((item) => (
                  <TableRow key={item.ref} className="transition-colors">
                    <TableCell className="font-medium">{item.title}</TableCell>
                    <DateCell value={item.start} />
                    <DateCell value={item.due} />
                  </TableRow>
                ))
              )}
            </TableBody>
          </Table>
        </div>
      </section>
    </div>
  )
}
