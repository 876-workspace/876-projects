import type { TaskRollupContract } from '@876/projects/contracts'

import { API_PRICE_LABEL, formatAmount } from '@/features/usage/usage-amounts'

function formatDuration(ms: number): string {
  const seconds = Math.max(0, Math.round(ms / 1000))
  if (seconds < 60) return `${seconds}s`
  if (seconds < 3600) return `${Math.floor(seconds / 60)}m ${seconds % 60}s`
  const hours = Math.floor(seconds / 3600)
  const minutes = Math.floor((seconds % 3600) / 60)
  return `${hours}h ${minutes}m`
}

export function RuntimeTaskRollups({
  rollups,
}: {
  rollups: TaskRollupContract[]
}) {
  if (rollups.length === 0) return null
  return (
    <section aria-label="Task runtime rollups" className="min-w-0">
      <h3 className="text-fg mb-2 text-sm font-medium">
        Task segments{' '}
        <span className="text-fg-muted font-normal">· derived</span>
      </h3>
      <ul className="divide-line divide-y">
        {rollups.map((rollup) => (
          <li key={rollup.taskId} className="py-2">
            <p className="text-fg font-mono text-xs">{rollup.taskId}</p>
            <p className="text-fg-muted mt-1 flex flex-wrap gap-x-3 gap-y-1 text-xs">
              <span>elapsed {formatDuration(rollup.elapsedMs)}</span>
              <span>model {formatDuration(rollup.modelMs)}</span>
              <span>tools {formatDuration(rollup.toolMs)}</span>
              {rollup.humanWaitMs > 0 ? (
                <span>waiting {formatDuration(rollup.humanWaitMs)}</span>
              ) : null}
              {rollup.quietMs > 0 ? (
                <span>quiet {formatDuration(rollup.quietMs)}</span>
              ) : null}
              <span>
                {rollup.toolCount} tools
                {rollup.failedTools > 0
                  ? ` (${rollup.failedTools} failed)`
                  : ''}
              </span>
              {rollup.editCount > 0 ? (
                <span>
                  {rollup.editCount} edits
                  {rollup.filesTouched > 0
                    ? ` · ${rollup.filesTouched} files`
                    : ''}
                </span>
              ) : null}
              {rollup.tokensIn !== null || rollup.tokensOut !== null ? (
                <span>
                  {rollup.tokensIn ?? 0} in / {rollup.tokensOut ?? 0} out
                  {rollup.apiValue !== null
                    ? ` · ${formatAmount(rollup.apiValue, rollup.currency)} ${API_PRICE_LABEL}`
                    : ''}
                </span>
              ) : null}
            </p>
          </li>
        ))}
      </ul>
    </section>
  )
}
