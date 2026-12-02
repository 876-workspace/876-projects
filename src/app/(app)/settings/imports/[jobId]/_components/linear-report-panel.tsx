import type { LinearReport } from '@876/projects/integration'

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

const LABELS: Record<keyof LinearReport['entities'], string> = {
  issues: 'Issues',
  relations: 'Parents and relations',
  projectTeams: 'Project Teams',
  initiatives: 'Initiatives',
  initiativeProjects: 'Initiative Projects',
  milestones: 'Milestones (Goals)',
  comments: 'Comments',
  attachments: 'Attachments',
}

/** Reconciliation per entity type, with the reason and source id of everything that did not import cleanly. */
export function LinearReportPanel({
  jobId,
  report,
}: {
  jobId: string
  report: LinearReport | null
}) {
  const base = `/api/import-jobs/${encodeURIComponent(jobId)}/linear/report`
  const entries = report
    ? (Object.keys(LABELS) as Array<keyof LinearReport['entities']>)
    : []
  const problems = report
    ? entries.flatMap((entity) =>
        report.entities[entity].items
          .filter((item) => item.outcome !== 'created' && item.outcome !== 'updated')
          .map((item) => ({ entity, ...item }))
      )
    : []
  return (
    <>
      <Card>
        <CardHeader>
          <CardTitle>Reconciliation report</CardTitle>
        </CardHeader>
        <CardContent className="px-0">
          <Table>
            <TableCaption className="sr-only">
              Reconciliation per entity type
            </TableCaption>
            <TableHeader>
              <TableRow>
                <TableHead>Entity</TableHead>
                <TableHead>Source</TableHead>
                <TableHead>Created</TableHead>
                <TableHead>Updated</TableHead>
                <TableHead>Skipped</TableHead>
                <TableHead>Failed</TableHead>
                <TableHead>Unsupported</TableHead>
                <TableHead>Conflicts</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {!report ? (
                <TableRow>
                  <TableCell
                    colSpan={8}
                    className="text-fg-muted py-12 text-center"
                  >
                    No report yet
                  </TableCell>
                </TableRow>
              ) : (
                entries.map((entity) => {
                  const row = report.entities[entity]
                  return (
                    <TableRow key={entity}>
                      <TableCell className="text-fg text-small">
                        {LABELS[entity]}
                      </TableCell>
                      {[
                        row.source,
                        row.created,
                        row.updated,
                        row.skipped,
                        row.failed,
                        row.unsupported,
                        row.conflicts,
                      ].map((value, index) => (
                        <TableCell
                          key={index}
                          className="text-fg text-small text-right tabular-nums"
                        >
                          {value}
                        </TableCell>
                      ))}
                    </TableRow>
                  )
                })
              )}
            </TableBody>
          </Table>
        </CardContent>
        <CardFooter className="text-fg-muted text-caption border-t">
          {report ? (
            <span className="flex gap-4">
              <a className="underline" href={`${base}?format=csv`} download>
                Download CSV
              </a>
              <a
                className="underline"
                href={base}
                download={`linear-import-${jobId}.json`}
              >
                Download JSON
              </a>
            </span>
          ) : (
            'Available after the import is committed'
          )}
        </CardFooter>
      </Card>
      {report ? (
        <Card>
          <CardHeader>
            <CardTitle>Needs attention</CardTitle>
          </CardHeader>
          <CardContent className="px-0">
            <Table>
              <TableCaption className="sr-only">
                Records that did not import cleanly
              </TableCaption>
              <TableHeader>
                <TableRow>
                  <TableHead>Entity</TableHead>
                  <TableHead>Source id</TableHead>
                  <TableHead>Outcome</TableHead>
                  <TableHead>Reason</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {problems.length === 0 ? (
                  <TableRow>
                    <TableCell
                      colSpan={4}
                      className="text-fg-muted py-12 text-center"
                    >
                      Nothing needs attention
                    </TableCell>
                  </TableRow>
                ) : (
                  problems.map((item) => (
                    <TableRow key={`${item.entity}:${item.sourceId}`}>
                      <TableCell className="text-fg text-small">
                        {LABELS[item.entity]}
                      </TableCell>
                      <TableCell className="text-fg text-caption font-mono">
                        {item.sourceId}
                      </TableCell>
                      <TableCell className="text-fg text-small">
                        {item.outcome}
                      </TableCell>
                      <TableCell className="text-fg-muted text-small">
                        {item.reason ?? ''}
                      </TableCell>
                    </TableRow>
                  ))
                )}
              </TableBody>
            </Table>
          </CardContent>
          <CardFooter className="text-fg-muted text-caption border-t">
            {`${problems.length} records in this view`}
          </CardFooter>
        </Card>
      ) : null}
    </>
  )
}
