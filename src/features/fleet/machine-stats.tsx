import type { Machine } from '@876/projects/contracts'
import { formatMb, formatMs } from './fleet-model'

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
            · {stats.totals.exit75Count} refused for capacity
          </p>
          {stats.keys.length ? (
            <div className="ds-table-wrap">
              <table className="ds-table" data-density="compact">
                <caption className="sr-only">Cost per kind of job</caption>
                <thead>
                  <tr>
                    <th scope="col">Job</th>
                    <th scope="col">p90 memory</th>
                    <th scope="col">p90 time</th>
                    <th scope="col">Runs</th>
                  </tr>
                </thead>
                <tbody>
                  {stats.keys.map((entry) => (
                    <tr key={entry.key}>
                      <td className="text-fg font-mono text-xs break-all">
                        {entry.key}
                      </td>
                      <td className="text-fg-muted text-xs tabular-nums">
                        {formatMb(entry.p90PeakMb)}
                      </td>
                      <td className="text-fg-muted text-xs tabular-nums">
                        {formatMs(entry.p90DurationMs)}
                      </td>
                      <td className="text-fg-muted text-xs tabular-nums">
                        {entry.samples}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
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
            <div className="ds-table-wrap">
              <table className="ds-table" data-density="compact">
                <caption className="sr-only">Waiting per day</caption>
                <thead>
                  <tr>
                    <th scope="col">Day</th>
                    <th scope="col">Minutes waiting</th>
                    <th scope="col">Refused</th>
                  </tr>
                </thead>
                <tbody>
                  {stats.daily.map((day) => (
                    <tr key={day.date}>
                      <td className="text-fg text-xs tabular-nums">
                        {day.date}
                      </td>
                      <td className="text-fg-muted text-xs tabular-nums">
                        {day.waitMinutes}
                      </td>
                      <td className="text-fg-muted text-xs tabular-nums">
                        {day.exit75Count}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : null}
        </div>
      )}
    </details>
  )
}
