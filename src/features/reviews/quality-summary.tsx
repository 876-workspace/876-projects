import type { ModelQuality } from '@876/projects/reviews'
import { ModelName } from '@/ai/catalog/model-name'
import { formatRate } from './review-labels'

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
        <table
          aria-label="Review quality by model"
          className="text-small w-full"
        >
          <thead>
            <tr>
              <th className="text-left">Model</th>
              <th className="text-left">Effort</th>
              <th className="text-left">Harness</th>
              <th className="text-left">Reviewed</th>
              <th className="text-left">Coverage</th>
              <th className="text-left">First-pass rate</th>
              <th className="text-left">Findings</th>
              <th className="text-left">Repair rate</th>
            </tr>
          </thead>
          <tbody>
            {quality.groups.map((group) => (
              <tr key={`${group.modelKey}|${group.effort}|${group.harnessKey}`}>
                <td>
                  <ModelName
                    modelKey={group.modelKey}
                    rawModelIdentifier={group.modelKey ?? 'Unknown'}
                    showEffort={false}
                    size={14}
                  />
                </td>
                <td>{group.effort ?? 'n/a'}</td>
                <td>{group.harnessKey ?? 'n/a'}</td>
                <td>
                  {group.reviewed} of {group.executions}
                </td>
                <td>{formatRate(group.reviewCoverage)}</td>
                <td>{formatRate(group.firstPassRate)}</td>
                <td>{group.findings}</td>
                <td>{formatRate(group.repairRate)}</td>
              </tr>
            ))}
          </tbody>
        </table>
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
