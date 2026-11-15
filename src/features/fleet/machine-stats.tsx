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
            <div className="overflow-x-auto">
              <table className="w-full min-w-[22rem] text-left text-xs">
                <caption className="sr-only">Cost per kind of job</caption>
                <thead className="text-fg-muted">
                  <tr>
                    <th scope="col" className="py-1 pr-3 font-medium">
                      Job
                    </th>
                    <th scope="col" className="py-1 pr-3 font-medium">
                      p90 memory
                    </th>
                    <th scope="col" className="py-1 pr-3 font-medium">
                      p90 time
                    </th>
                    <th scope="col" className="py-1 font-medium">
                      Runs
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-line divide-y">
                  {stats.keys.map((entry) => (
                    <tr key={entry.key}>
                      <td className="text-fg py-1 pr-3 font-mono break-all">
                        {entry.key}
                      </td>
                      <td className="py-1 pr-3 tabular-nums">
                        {formatMb(entry.p90PeakMb)}
                      </td>
                      <td className="py-1 pr-3 tabular-nums">
                        {formatMs(entry.p90DurationMs)}
                      </td>
                      <td className="py-1 tabular-nums">{entry.samples}</td>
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
            <div className="overflow-x-auto">
              <table className="w-full min-w-[16rem] text-left text-xs">
                <caption className="sr-only">Waiting per day</caption>
                <thead className="text-fg-muted">
                  <tr>
                    <th scope="col" className="py-1 pr-3 font-medium">
                      Day
                    </th>
                    <th scope="col" className="py-1 pr-3 font-medium">
                      Minutes waiting
                    </th>
                    <th scope="col" className="py-1 font-medium">
                      Refused
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-line divide-y">
                  {stats.daily.map((day) => (
                    <tr key={day.date}>
                      <td className="py-1 pr-3 tabular-nums">{day.date}</td>
                      <td className="py-1 pr-3 tabular-nums">
                        {day.waitMinutes}
                      </td>
                      <td className="py-1 tabular-nums">{day.exit75Count}</td>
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
