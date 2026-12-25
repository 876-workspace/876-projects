import type { Machine } from '@876/projects/contracts'
import { formatMb, formatMs } from './fleet-model'
import {
  Table,
  TableBody,
  TableCaption,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/design-system/data/table'

/** Per-machine heavy-work statistics: what each kind of job costs, what cannot fit, and the waiting it caused. */
export function MachineStats({ machine }: { machine: Machine }) {
  const stats = machine.heavyStats
  return (
    <details className="group" data-testid="machine-stats">
      <summary className="text-fg-muted hover:text-fg focus-visible:outline-info flex min-h-11 cursor-pointer items-center text-xs font-medium focus-visible:outline-2">
        Heavy work stats
      </summary>
      {!stats ? (
        <p className="text-fg-muted pb-2 text-xs">
          No statistics reported yet.
        </p>
      ) : (
        <div className="space-y-3 pb-2">
          <p className="text-fg-muted text-xs">
            Last {stats.sinceDays} days · {stats.totals.waitMinutes} min waiting
          </p>
          {stats.keys.length ? (
            <div>
              <Table density="compact">
                <TableCaption className="sr-only">
                  Cost per kind of job
                </TableCaption>
                <TableHeader>
                  <TableRow>
                    <TableHead scope="col">Job</TableHead>
                    <TableHead scope="col">p90 memory</TableHead>
                    <TableHead scope="col">p90 time</TableHead>
                    <TableHead scope="col">Runs</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {stats.keys.map((entry) => (
                    <TableRow key={entry.key}>
                      <TableCell className="text-fg font-mono text-xs break-all whitespace-normal">
                        {entry.key}
                      </TableCell>
                      <TableCell className="text-fg-muted text-xs whitespace-normal tabular-nums">
                        {formatMb(entry.p90PeakMb)}
                      </TableCell>
                      <TableCell className="text-fg-muted text-xs whitespace-normal tabular-nums">
                        {formatMs(entry.p90DurationMs)}
                      </TableCell>
                      <TableCell className="text-fg-muted text-xs whitespace-normal tabular-nums">
                        {entry.samples}
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </div>
          ) : null}
          {stats.cannotFit.length ? (
            <div>
              <h4 className="text-fg-muted text-xs font-medium">Cannot fit</h4>
              <ul className="text-fg space-y-0.5 text-xs">
                {stats.cannotFit.map((entry) => (
                  <li key={entry.key} className="break-words">
                    {entry.reason}
                  </li>
                ))}
              </ul>
            </div>
          ) : null}
          {stats.daily.length ? (
            <div>
              <Table density="compact">
                <TableCaption className="sr-only">Waiting per day</TableCaption>
                <TableHeader>
                  <TableRow>
                    <TableHead scope="col">Day</TableHead>
                    <TableHead scope="col">Minutes waiting</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {stats.daily.map((day) => (
                    <TableRow key={day.date}>
                      <TableCell className="text-fg text-xs whitespace-normal tabular-nums">
                        {day.date}
                      </TableCell>
                      <TableCell className="text-fg-muted text-xs whitespace-normal tabular-nums">
                        {day.waitMinutes}
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </div>
          ) : null}
        </div>
      )}
    </details>
  )
}
