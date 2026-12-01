import type { TemplatePreview } from '@/features/templates/types'
import { formatDay } from '@/features/finance/format-money'

import {
  Card,
  CardContent,
  CardFooter,
  CardHeader,
  CardTitle,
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
import { Callout } from '@/design-system/data/callout'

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
    <TableCell className="text-fg text-small whitespace-nowrap tabular-nums">
      {value === null ? (
        <span className="text-fg-muted">—</span>
      ) : (
        formatDay(value)
      )}
    </TableCell>
  )
}

/** Projects-owned rendering of the template preview. */
export function ProjectsTemplatePreviewTable({
  preview,
}: {
  preview: TemplatePreview
}) {
  const missing = missingGroups(preview.missing)

  return (
    <div className="flex flex-col gap-5">
      {missing.length > 0 ? (
        <Callout
          tone="negative"
          role="alert"
          label="Some references are missing here"
        >
          <ul className="text-fg-muted text-caption ml-4 flex list-disc flex-col gap-1">
            {missing.map((group) => (
              <li key={group.label}>
                {`${group.label}: ${group.keys.join(', ')}`}
              </li>
            ))}
          </ul>
        </Callout>
      ) : null}

      <p className="text-fg-muted text-small">
        {`Starts ${formatDay(preview.startDate)}`}
      </p>

      <Card>
        <CardHeader>
          <CardTitle>Goals</CardTitle>
        </CardHeader>
        <CardContent className="px-0">
          <Table>
            <TableCaption className="sr-only">Preview goals</TableCaption>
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
                  <TableCell colSpan={3} className="py-8">
                    <Empty>
                      <EmptyHeader>
                        <EmptyTitle>No goals</EmptyTitle>
                      </EmptyHeader>
                    </Empty>
                  </TableCell>
                </TableRow>
              ) : (
                preview.goals.map((goal) => (
                  <TableRow key={goal.ref}>
                    <TableCell className="text-fg text-small font-medium">
                      {goal.name}
                    </TableCell>
                    <DateCell value={goal.start} />
                    <DateCell value={goal.end} />
                  </TableRow>
                ))
              )}
            </TableBody>
          </Table>
        </CardContent>
        <CardFooter className="text-fg-muted text-caption">
          {`${preview.goals.length} goals in this view`}
        </CardFooter>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>Work items</CardTitle>
        </CardHeader>
        <CardContent className="px-0">
          <Table>
            <TableCaption className="sr-only">Preview work items</TableCaption>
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
                  <TableCell colSpan={3} className="py-8">
                    <Empty>
                      <EmptyHeader>
                        <EmptyTitle>No work items</EmptyTitle>
                      </EmptyHeader>
                    </Empty>
                  </TableCell>
                </TableRow>
              ) : (
                preview.workItems.map((item) => (
                  <TableRow key={item.ref}>
                    <TableCell className="text-fg text-small font-medium">
                      {item.title}
                    </TableCell>
                    <DateCell value={item.start} />
                    <DateCell value={item.due} />
                  </TableRow>
                ))
              )}
            </TableBody>
          </Table>
        </CardContent>
        <CardFooter className="text-fg-muted text-caption">
          {`${preview.workItems.length} work items in this view`}
        </CardFooter>
      </Card>
    </div>
  )
}
