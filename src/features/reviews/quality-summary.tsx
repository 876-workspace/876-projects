import type { ModelQuality } from '@876/projects/reviews'
import { ModelName } from '@/ai/catalog/model-name'
import { formatRate } from './review-labels'
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/design-system/data/table'

/**
 * Per-model review figures exactly as the API computes them. No chart, no
 * ranking: rows keep the API order and null figures print "n/a".
 */
export function QualitySummary({ quality }: { quality: ModelQuality }) {
  if (quality.groups.length === 0)
    return (
      <p className="text-fg-muted text-small">
        No reviewed work in this period.
      </p>
    )
  return (
    <div className="flex flex-col gap-2">
      <div className="max-w-full overflow-x-auto">
        <Table aria-label="Review quality by model">
          <TableHeader>
            <TableRow>
              <TableHead>Model</TableHead>
              <TableHead>Effort</TableHead>
              <TableHead>Harness</TableHead>
              <TableHead>Reviewed</TableHead>
              <TableHead>Coverage</TableHead>
              <TableHead>First-pass rate</TableHead>
              <TableHead>Findings</TableHead>
              <TableHead>Repair rate</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {quality.groups.map((group) => (
              <TableRow
                key={`${group.modelKey}|${group.effort}|${group.harnessKey}`}
              >
                <TableCell className="whitespace-normal">
                  <ModelName
                    modelKey={group.modelKey}
                    rawModelIdentifier={group.modelKey ?? 'Unknown'}
                    showEffort={false}
                    size={14}
                  />
                </TableCell>
                <TableCell className="whitespace-normal">
                  {group.effort ?? 'n/a'}
                </TableCell>
                <TableCell className="whitespace-normal">
                  {group.harnessKey ?? 'n/a'}
                </TableCell>
                <TableCell className="whitespace-normal">
                  {group.reviewed} of {group.executions}
                </TableCell>
                <TableCell className="whitespace-normal">
                  {formatRate(group.reviewCoverage)}
                </TableCell>
                <TableCell className="whitespace-normal">
                  {formatRate(group.firstPassRate)}
                </TableCell>
                <TableCell className="whitespace-normal">
                  {group.findings}
                </TableCell>
                <TableCell className="whitespace-normal">
                  {formatRate(group.repairRate)}
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </div>
      {quality.notes.length > 0 ? (
        <ul aria-label="Notes" className="text-fg-muted text-caption">
          {quality.notes.map((note) => (
            <li key={note}>{note}</li>
          ))}
        </ul>
      ) : null}
    </div>
  )
}
